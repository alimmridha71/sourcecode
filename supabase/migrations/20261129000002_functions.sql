-- SourceHub business functions. Trusted operations run as SECURITY DEFINER and are
-- only executable by service_role (server code), never by browser clients.

create sequence if not exists public.order_number_seq start 1001;
create sequence if not exists public.ticket_number_seq start 1001;

alter table public.orders
  alter column order_number set default ('SH-' || to_char(now(), 'YYMMDD') || '-' || lpad(nextval('public.order_number_seq')::text, 6, '0'));
alter table public.support_tickets
  alter column ticket_number set default ('TKT-' || lpad(nextval('public.ticket_number_seq')::text, 6, '0'));

-- ---------------------------------------------------------------------------
-- Role helpers (used by RLS). They read user_roles, never JWT claims a user can edit.
-- ---------------------------------------------------------------------------
create or replace function public.current_role_of(p_user uuid)
returns public.app_role language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.role from public.user_roles r join public.profiles p on p.id = r.user_id
      where r.user_id = p_user and p.status = 'active'),
    'customer'::public.app_role);
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.current_role_of(auth.uid()) in ('admin', 'super_admin');
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and public.current_role_of(auth.uid()) = 'super_admin';
$$;

create or replace function public.has_purchased(p_product uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.entitlements e
    where e.user_id = auth.uid() and e.product_id = p_product and e.source = 'purchase' and e.status = 'active');
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> profile + customer role. Role is NEVER read from user metadata.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, lower(new.email), nullif(left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120), ''))
  on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'customer') on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep profile email in sync with auth email changes.
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = lower(new.email) where id = new.id;
  end if;
  return new;
end;
$$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------------
-- License key generator
-- ---------------------------------------------------------------------------
create or replace function public.generate_license_key()
returns text language plpgsql volatile as $$
declare h text := upper(replace(gen_random_uuid()::text, '-', ''));
begin
  return 'SH-' || substr(h, 1, 5) || '-' || substr(h, 6, 5) || '-' || substr(h, 11, 5) || '-' || substr(h, 16, 5);
end;
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window, shared across all worker isolates)
-- ---------------------------------------------------------------------------
create or replace function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_count int;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1 else rl.count + 1 end,
    window_start = case when rl.window_start < now() - make_interval(secs => p_window_seconds) then now() else rl.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Entitlements for a paid order (idempotent). Guest orders are granted when claimed.
-- ---------------------------------------------------------------------------
create or replace function public.grant_order_entitlements(p_order_id uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  it record;
  v_ent uuid;
  v_count int := 0;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or o.status <> 'paid' or o.user_id is null then
    return 0;
  end if;

  for it in
    select oi.id as item_id, oi.license_type, oi.quantity, p.id as product_id, p.download_limit, p.download_expiry_days, p.max_activations
    from public.order_items oi join public.products p on p.id = oi.product_id
    where oi.order_id = o.id
  loop
    insert into public.entitlements (user_id, product_id, source, order_id, order_item_id, download_limit, expires_at)
    values (o.user_id, it.product_id, 'purchase', o.id, it.item_id, it.download_limit,
      case when it.download_expiry_days is null then null else now() + make_interval(days => it.download_expiry_days) end)
    on conflict (user_id, product_id) do update set
      status = 'active', source = 'purchase', revoked_at = null, revoke_reason = null,
      order_id = excluded.order_id, order_item_id = excluded.order_item_id,
      downloads_used = 0, download_limit = excluded.download_limit, expires_at = excluded.expires_at
      where public.entitlements.status <> 'active' or public.entitlements.source <> 'purchase';

    select id into v_ent from public.entitlements where user_id = o.user_id and product_id = it.product_id;

    insert into public.licenses (entitlement_id, user_id, product_id, license_key, license_type, max_activations)
    -- Quantity buys additional activations (e.g. 3 licenses = 3x domains).
    values (v_ent, o.user_id, it.product_id, public.generate_license_key(), it.license_type, it.max_activations * it.quantity)
    on conflict (entitlement_id) do update set status = 'active',
      max_activations = greatest(public.licenses.max_activations, excluded.max_activations)
      where public.licenses.status <> 'active';
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Membership activation / extension / upgrade
-- ---------------------------------------------------------------------------
create or replace function public.activate_membership(p_user uuid, p_plan uuid, p_order uuid, p_actor uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pl public.membership_plans%rowtype;
  cur public.memberships%rowtype;
  v_new_exp timestamptz;
  v_id uuid;
begin
  select * into pl from public.membership_plans where id = p_plan;
  if not found then raise exception 'plan_not_found'; end if;

  select * into cur from public.memberships
    where user_id = p_user and status = 'active' and (expires_at is null or expires_at > now())
    order by expires_at desc nulls first limit 1 for update;

  if found and cur.plan_id = p_plan then
    -- Renewal of the same plan: extend from the later of now / current expiry.
    if pl.interval = 'lifetime' then
      v_new_exp := null;
    else
      v_new_exp := greatest(coalesce(cur.expires_at, now()), now()) + make_interval(days => pl.duration_days);
    end if;
    update public.memberships set expires_at = v_new_exp, order_id = p_order where id = cur.id;
    insert into public.membership_history (membership_id, action, previous_expires_at, new_expires_at, order_id, actor_id)
    values (cur.id, 'renewed', cur.expires_at, v_new_exp, p_order, p_actor);
    return cur.id;
  end if;

  if found then
    -- Plan change (upgrade/downgrade): close the current membership, start the new one.
    update public.memberships set status = 'cancelled', cancelled_at = now(), auto_renew = false where id = cur.id;
    insert into public.membership_history (membership_id, action, previous_expires_at, new_expires_at, order_id, actor_id, note)
    values (cur.id, 'replaced', cur.expires_at, now(), p_order, p_actor, 'Replaced by plan ' || pl.slug);
  end if;

  v_new_exp := case when pl.interval = 'lifetime' then null else now() + make_interval(days => pl.duration_days) end;
  insert into public.memberships (user_id, plan_id, order_id, status, started_at, expires_at, auto_renew)
  values (p_user, p_plan, p_order, 'active', now(), v_new_exp, false)
  returning id into v_id;
  insert into public.membership_history (membership_id, action, new_expires_at, order_id, actor_id)
  values (v_id, 'activated', v_new_exp, p_order, p_actor);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mark an order paid. Called ONLY after server-side provider verification.
-- Transactional, row-locked, idempotent (duplicate callbacks are no-ops).
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_paid(
  p_order_id uuid, p_payment_id uuid, p_txn_id text, p_amount numeric, p_currency text,
  p_raw jsonb default '{}'::jsonb, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_updated int;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;

  if o.status = 'paid' then
    return jsonb_build_object('status', 'already_paid', 'order_number', o.order_number);
  end if;
  if o.status not in ('pending', 'failed') then
    raise exception 'order_not_payable';
  end if;
  if upper(p_currency) <> o.currency then
    raise exception 'currency_mismatch';
  end if;
  if round(p_amount, 2) < o.total then
    raise exception 'amount_mismatch';
  end if;

  update public.payments set status = 'succeeded', provider_txn_id = coalesce(p_txn_id, provider_txn_id),
    raw_verify = p_raw, verified_at = now(), failure_reason = null
  where id = p_payment_id and order_id = p_order_id;
  get diagnostics v_updated = row_count;
  if v_updated = 0 then raise exception 'payment_not_found'; end if;

  update public.orders set status = 'paid', paid_at = now() where id = o.id;

  perform public.grant_order_entitlements(o.id);

  -- Purchased items leave the customer's saved cart.
  if o.user_id is not null then
    delete from public.cart_items ci using public.carts c, public.order_items oi
    where ci.cart_id = c.id and c.user_id = o.user_id and oi.order_id = o.id and oi.product_id = ci.product_id;
  end if;

  update public.products p set sales_count = p.sales_count + oi.quantity
  from public.order_items oi where oi.order_id = o.id and oi.product_id = p.id;

  if o.coupon_id is not null then
    insert into public.coupon_redemptions (coupon_id, order_id, user_id, email, amount)
    values (o.coupon_id, o.id, o.user_id, o.customer_email, o.discount_total)
    on conflict (order_id) do nothing;
    get diagnostics v_updated = row_count;
    if v_updated > 0 then
      update public.coupons set used_count = used_count + 1 where id = o.coupon_id;
    end if;
  end if;

  if o.kind = 'membership' and o.user_id is not null and o.membership_plan_id is not null then
    perform public.activate_membership(o.user_id, o.membership_plan_id, o.id, p_actor);
  end if;

  insert into public.invoices (order_id, invoice_number, data)
  values (o.id, 'INV-' || substr(o.order_number, 4),
    jsonb_build_object('customer_name', o.customer_name, 'customer_email', o.customer_email, 'billing', o.billing,
      'currency', o.currency, 'subtotal', o.subtotal, 'discount', o.discount_total + o.membership_discount,
      'tax', o.tax_total, 'total', o.total))
  on conflict (order_id) do nothing;

  if o.user_id is not null then
    insert into public.notifications (user_id, type, title, body, link)
    values (o.user_id, 'order_paid', 'Payment confirmed', 'Order ' || o.order_number || ' is paid. Your downloads are ready.', '/account/downloads');
  end if;

  if p_actor is not null then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (p_actor, 'order.manual_mark_paid', 'order', o.id::text, jsonb_build_object('payment_id', p_payment_id, 'txn', p_txn_id));
  end if;

  return jsonb_build_object('status', 'paid', 'order_number', o.order_number);
end;
$$;

-- Attach verified guest orders to an account whose email is confirmed.
create or replace function public.claim_guest_orders(p_user uuid)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_email text;
  o record;
  v_count int := 0;
begin
  select lower(email) into v_email from auth.users where id = p_user and email_confirmed_at is not null;
  if v_email is null then return 0; end if;
  for o in select id from public.orders where user_id is null and lower(customer_email) = v_email for update loop
    update public.orders set user_id = p_user where id = o.id;
    perform public.grant_order_entitlements(o.id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Refunds: full refund revokes the order's entitlements, licenses and membership.
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_refunded(p_order_id uuid, p_amount numeric, p_actor uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_refunded numeric;
  v_full boolean;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status not in ('paid', 'partially_refunded') then raise exception 'order_not_refundable'; end if;
  if p_amount <= 0 then raise exception 'invalid_amount'; end if;

  update public.payments set refunded_amount = refunded_amount + p_amount,
    status = case when refunded_amount + p_amount >= amount then 'refunded'::public.payment_status else status end
  where id = (select id from public.payments where order_id = o.id and status in ('succeeded', 'refunded') order by verified_at desc nulls last limit 1)
  returning refunded_amount into v_refunded;
  if v_refunded is null then raise exception 'payment_not_found'; end if;
  if v_refunded > o.total then raise exception 'refund_exceeds_total'; end if;

  v_full := v_refunded >= o.total;
  update public.orders set status = case when v_full then 'refunded'::public.order_status else 'partially_refunded'::public.order_status end,
    refunded_at = now() where id = o.id;

  if v_full then
    update public.entitlements set status = 'revoked', revoked_at = now(), revoke_reason = coalesce(p_reason, 'refunded')
      where order_id = o.id;
    update public.licenses l set status = 'revoked' from public.entitlements e
      where l.entitlement_id = e.id and e.order_id = o.id;
    update public.memberships set status = 'revoked', revoked_at = now(), revoke_reason = coalesce(p_reason, 'refunded')
      where order_id = o.id and status = 'active';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'order.refund', 'order', o.id::text, jsonb_build_object('amount', p_amount, 'full', v_full, 'reason', p_reason));
  return jsonb_build_object('status', case when v_full then 'refunded' else 'partially_refunded' end, 'refunded_amount', v_refunded);
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic download consumption. The TS layer decides eligibility; this function
-- re-checks limits under a row lock so concurrent requests cannot exceed them.
-- ---------------------------------------------------------------------------
create or replace function public.consume_download(
  p_user uuid, p_product uuid, p_file uuid, p_entitlement uuid, p_membership uuid,
  p_access text, p_ip text default null, p_ua text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_log uuid;
  v_rows int;
  m public.memberships%rowtype;
  pl public.membership_plans%rowtype;
  v_today int;
begin
  if p_access in ('purchase', 'admin_grant') then
    update public.entitlements set downloads_used = downloads_used + 1
    where id = p_entitlement and user_id = p_user and product_id = p_product and status = 'active'
      and (download_limit is null or downloads_used < download_limit)
      and (expires_at is null or expires_at > now());
    get diagnostics v_rows = row_count;
    if v_rows = 0 then raise exception 'download_not_allowed'; end if;
  elsif p_access = 'membership' then
    select * into m from public.memberships where id = p_membership and user_id = p_user for update;
    if not found or m.status <> 'active' or (m.expires_at is not null and m.expires_at <= now()) then
      raise exception 'membership_inactive';
    end if;
    select * into pl from public.membership_plans where id = m.plan_id;
    if pl.total_download_limit is not null and m.downloads_used >= pl.total_download_limit then
      raise exception 'download_limit_reached';
    end if;
    if pl.daily_download_limit is not null then
      select count(*) into v_today from public.download_logs
        where membership_id = m.id and created_at > now() - interval '24 hours';
      if v_today >= pl.daily_download_limit then raise exception 'daily_limit_reached'; end if;
    end if;
    update public.memberships set downloads_used = downloads_used + 1 where id = m.id;
  elsif p_access <> 'admin' then
    raise exception 'invalid_access_type';
  end if;

  insert into public.download_logs (user_id, product_id, file_id, entitlement_id, membership_id, access_type, ip, user_agent)
  values (p_user, p_product, p_file, p_entitlement, p_membership, p_access, p_ip, left(p_ua, 300))
  returning id into v_log;
  return v_log;
end;
$$;

-- Expire memberships / entitlements whose time is up (run from a cron or on demand).
create or replace function public.expire_stale_access()
returns void language sql security definer set search_path = public as $$
  update public.memberships set status = 'expired' where status = 'active' and expires_at is not null and expires_at <= now();
  update public.entitlements set status = 'expired' where status = 'active' and expires_at is not null and expires_at <= now();
$$;

-- ---------------------------------------------------------------------------
-- Product rating aggregates
-- ---------------------------------------------------------------------------
create or replace function public.refresh_product_rating()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_product uuid := coalesce(new.product_id, old.product_id);
begin
  update public.products p set
    rating_avg = coalesce((select round(avg(rating)::numeric, 2) from public.reviews r where r.product_id = v_product and r.status = 'approved'), 0),
    review_count = (select count(*) from public.reviews r where r.product_id = v_product and r.status = 'approved')
  where p.id = v_product;
  return null;
end;
$$;
create trigger reviews_refresh_rating after insert or update or delete on public.reviews
  for each row execute function public.refresh_product_rating();

-- Customers may only create pending reviews; staff fields are reset on customer writes.
create or replace function public.guard_review_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() and auth.uid() is not null then
    new.status := 'pending';
    new.admin_response := case when tg_op = 'UPDATE' then old.admin_response else null end;
    new.responded_at := case when tg_op = 'UPDATE' then old.responded_at else null end;
    new.is_demo := false;
    new.user_id := auth.uid();
  end if;
  return new;
end;
$$;
create trigger reviews_guard before insert or update on public.reviews
  for each row execute function public.guard_review_write();

-- Ticket activity keeps status/updated_at in sync.
create or replace function public.touch_ticket_on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.support_tickets set
    status = case when new.is_staff then 'awaiting_customer'::public.ticket_status else 'awaiting_staff'::public.ticket_status end,
    updated_at = now()
  where id = new.ticket_id and status not in ('closed');
  return new;
end;
$$;
create trigger support_messages_touch after insert on public.support_messages
  for each row execute function public.touch_ticket_on_message();

-- Customer-written support messages can never impersonate staff.
create or replace function public.guard_support_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.is_staff := false;
    new.sender_id := auth.uid();
  end if;
  return new;
end;
$$;
create trigger support_messages_guard before insert on public.support_messages
  for each row execute function public.guard_support_message();

-- ---------------------------------------------------------------------------
-- Execution privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.mark_order_refunded(uuid, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.grant_order_entitlements(uuid) from public, anon, authenticated;
revoke execute on function public.activate_membership(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.claim_guest_orders(uuid) from public, anon, authenticated;
revoke execute on function public.consume_download(uuid, uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.expire_stale_access() from public, anon, authenticated;
revoke execute on function public.current_role_of(uuid) from public, anon;

grant execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) to service_role;
grant execute on function public.mark_order_refunded(uuid, numeric, uuid, text) to service_role;
grant execute on function public.grant_order_entitlements(uuid) to service_role;
grant execute on function public.activate_membership(uuid, uuid, uuid, uuid) to service_role;
grant execute on function public.claim_guest_orders(uuid) to service_role;
grant execute on function public.consume_download(uuid, uuid, uuid, uuid, uuid, text, text, text) to service_role;
grant execute on function public.check_rate_limit(text, int, int) to service_role;
grant execute on function public.expire_stale_access() to service_role;
