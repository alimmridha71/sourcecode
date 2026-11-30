-- Security hardening (static audit follow-up). Safe to re-apply after supabase/rollback/20261130000008_security_hardening.down.sql.
--
--   1. Reviews: customers may only edit their own review text/rating while they still own the product.
--   2. Payments: exceptional transactions go to an admin review queue instead of granting access.
--   3. Refunds: explicit remaining-amount check (row lock already serialises concurrent refunds).

-- ---------------------------------------------------------------------------
-- 1. Reviews
-- ---------------------------------------------------------------------------
-- Column-level privileges: the browser roles can only ever write these columns.
revoke insert, update on public.reviews from anon, authenticated;
grant insert (product_id, user_id, reviewer_name, rating, title, body) on public.reviews to authenticated;
grant update (rating, title, body) on public.reviews to authenticated;

drop policy if exists reviews_update_own on public.reviews;
-- A customer edits only their own review, and only while they still own the product (re-verified on every edit).
create policy reviews_update_own on public.reviews for update to authenticated
  using (user_id = auth.uid() and public.has_purchased(product_id))
  with check (user_id = auth.uid() and public.has_purchased(product_id));
drop policy if exists reviews_admin_update on public.reviews;
create policy reviews_admin_update on public.reviews for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Defence in depth (also covers any future grant mistakes): customers can't touch
-- ownership, moderation or demo fields; edited reviews go back to moderation.
create or replace function public.guard_review_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Server (service role, no auth.uid()) and admins are trusted.
  if auth.uid() is null or public.is_admin() then return new; end if;

  if length(coalesce(new.title, '')) > 200 then raise exception 'review_title_too_long'; end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid() then raise exception 'review_owner_mismatch'; end if;
    if not public.has_purchased(new.product_id) then raise exception 'not_a_verified_purchaser'; end if;
    -- The public name comes from the customer's own profile, never from the request
    -- (no posting as "SourceHub Official").
    select coalesce(nullif(trim(p.full_name), ''), split_part(p.email, '@', 1), 'Customer')
      into new.reviewer_name from public.profiles p where p.id = auth.uid();
    new.status := 'pending';
    new.is_demo := false;
    new.admin_response := null;
    new.responded_at := null;
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.product_id is distinct from old.product_id
     or new.status is distinct from old.status
     or new.is_demo is distinct from old.is_demo
     or new.admin_response is distinct from old.admin_response
     or new.responded_at is distinct from old.responded_at
     or new.reviewer_name is distinct from old.reviewer_name
     or new.created_at is distinct from old.created_at then
    raise exception 'review_field_locked';
  end if;
  if old.user_id is distinct from auth.uid() then raise exception 'review_owner_mismatch'; end if;
  if not public.has_purchased(old.product_id) then raise exception 'not_a_verified_purchaser'; end if;
  if new.rating is distinct from old.rating or new.title is distinct from old.title or new.body is distinct from old.body then
    new.status := 'pending';
  end if;
  return new;
end $$;
revoke execute on function public.guard_review_write() from public, anon, authenticated;

drop trigger if exists reviews_guard on public.reviews;
create trigger reviews_guard before insert or update on public.reviews
  for each row execute function public.guard_review_write();

-- ---------------------------------------------------------------------------
-- 2. Payment review queue
-- ---------------------------------------------------------------------------
create table if not exists public.payment_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders (id) on delete set null,
  payment_id uuid references public.payments (id) on delete set null,
  provider text,
  reason text not null check (reason ~ '^[a-z_]{3,60}$'),
  amount numeric(12, 2),
  currency text,
  expected_amount numeric(12, 2),
  expected_currency text,
  order_status text,
  provider_txn_id text,
  raw jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  seen_count int not null default 1,
  last_seen_at timestamptz not null default now(),
  resolution_note text check (length(resolution_note) <= 2000),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One row per payment+reason: duplicate callbacks only bump seen_count.
create unique index if not exists payment_reviews_payment_reason_uniq on public.payment_reviews (payment_id, reason) where payment_id is not null;
create index if not exists payment_reviews_status_idx on public.payment_reviews (status, created_at desc);
drop trigger if exists set_updated_at on public.payment_reviews;
create trigger set_updated_at before update on public.payment_reviews for each row execute function public.set_updated_at();

alter table public.payment_reviews enable row level security;
revoke all on public.payment_reviews from anon, authenticated;
grant select on public.payment_reviews to authenticated;
grant all on public.payment_reviews to service_role;
drop policy if exists payment_reviews_admin_read on public.payment_reviews;
create policy payment_reviews_admin_read on public.payment_reviews for select to authenticated using (public.is_admin());

create or replace function public.queue_payment_review(
  p_order_id uuid, p_payment_id uuid, p_provider text, p_reason text, p_amount numeric, p_currency text,
  p_txn_id text, p_raw jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_id uuid;
begin
  select * into o from public.orders where id = p_order_id;
  insert into public.payment_reviews (order_id, payment_id, provider, reason, amount, currency, expected_amount, expected_currency, order_status, provider_txn_id, raw)
  values (p_order_id, p_payment_id, p_provider, p_reason, p_amount, upper(p_currency), o.total, o.currency, o.status::text, nullif(p_txn_id, ''), coalesce(p_raw, '{}'::jsonb))
  on conflict (payment_id, reason) where payment_id is not null
  do update set seen_count = public.payment_reviews.seen_count + 1, last_seen_at = now(), raw = excluded.raw
  returning id into v_id;
  if p_payment_id is not null then
    update public.payments set failure_reason = 'needs_review: ' || p_reason, raw_verify = coalesce(p_raw, raw_verify)
    where id = p_payment_id and status <> 'succeeded';
  end if;
  insert into public.audit_logs (action, entity_type, entity_id, metadata)
  values ('payment.needs_review', 'order', p_order_id::text, jsonb_build_object('reason', p_reason, 'payment_id', p_payment_id, 'amount', p_amount, 'currency', p_currency));
  return v_id;
end $$;
revoke execute on function public.queue_payment_review(uuid, uuid, text, text, numeric, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.queue_payment_review(uuid, uuid, text, text, numeric, text, text, jsonb) to service_role;

-- The original function keeps doing the actual work, but can no longer be called directly.
alter function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) rename to mark_order_paid_unchecked;
revoke execute on function public.mark_order_paid_unchecked(uuid, uuid, text, numeric, text, jsonb, uuid) from public, anon, authenticated, service_role;

-- Every path that marks an order paid (gateway callbacks, manual wallet confirmation,
-- admin confirmation, free orders) goes through these checks. Anything unusual is
-- queued for an admin and NO access is granted.
create or replace function public.mark_order_paid(
  p_order_id uuid, p_payment_id uuid, p_txn_id text, p_amount numeric, p_currency text,
  p_raw jsonb default '{}'::jsonb, p_actor uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  pay public.payments%rowtype;
  v_reason text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  select * into pay from public.payments where id = p_payment_id and order_id = p_order_id for update;
  if not found then raise exception 'payment_not_found'; end if;

  if o.status = 'paid' then
    -- Same payment reported again (duplicate callback / webhook retry): harmless.
    if pay.status = 'succeeded' then
      return jsonb_build_object('status', 'already_paid', 'order_number', o.order_number);
    end if;
    v_reason := 'duplicate_payment'; -- a second, different payment for an already paid order
  elsif o.status = 'cancelled' then
    v_reason := 'late_payment_cancelled_order';
  elsif o.status in ('refunded', 'partially_refunded') then
    v_reason := 'payment_on_refunded_order';
  elsif o.status not in ('pending', 'failed') then
    v_reason := 'order_not_payable';
  elsif upper(coalesce(p_currency, '')) <> o.currency then
    v_reason := 'currency_mismatch';
  elsif p_amount is null or round(p_amount, 2) <> o.total then
    v_reason := 'amount_mismatch'; -- under- AND over-payments need a human
  end if;

  if v_reason is not null then
    perform public.queue_payment_review(o.id, pay.id, pay.provider, v_reason, p_amount, p_currency, p_txn_id, p_raw);
    return jsonb_build_object('status', 'needs_review', 'reason', v_reason, 'order_number', o.order_number);
  end if;

  return public.mark_order_paid_unchecked(p_order_id, p_payment_id, p_txn_id, p_amount, p_currency, p_raw, p_actor);
end $$;
revoke execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Refunds: explicit remaining-amount check under the order row lock.
-- ---------------------------------------------------------------------------
create or replace function public.mark_order_refunded(p_order_id uuid, p_amount numeric, p_actor uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  v_payment uuid;
  v_already numeric;
  v_refunded numeric;
  v_full boolean;
begin
  -- The row lock serialises concurrent refund requests for the same order.
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.status not in ('paid', 'partially_refunded') then raise exception 'order_not_refundable'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'invalid_amount'; end if;

  select id, refunded_amount into v_payment, v_already from public.payments
   where order_id = o.id and status in ('succeeded', 'refunded') order by verified_at desc nulls last limit 1 for update;
  if v_payment is null then raise exception 'payment_not_found'; end if;
  if v_already + p_amount > o.total then raise exception 'refund_exceeds_remaining'; end if;

  update public.payments set refunded_amount = refunded_amount + p_amount,
    status = case when refunded_amount + p_amount >= amount then 'refunded'::public.payment_status else status end
  where id = v_payment
  returning refunded_amount into v_refunded;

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
  values (p_actor, 'order.refund', 'order', o.id::text, jsonb_build_object('amount', p_amount, 'full', v_full, 'reason', p_reason, 'refunded_total', v_refunded));
  return jsonb_build_object('status', case when v_full then 'refunded' else 'partially_refunded' end, 'refunded_amount', v_refunded, 'remaining', o.total - v_refunded);
end $$;
revoke execute on function public.mark_order_refunded(uuid, numeric, uuid, text) from public, anon, authenticated;
grant execute on function public.mark_order_refunded(uuid, numeric, uuid, text) to service_role;
