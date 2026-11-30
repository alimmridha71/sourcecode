-- ROLLBACK for supabase/migrations/20261130000008_security_hardening.sql
--
-- Restores the exact pre-0008 behaviour (definitions copied from 20261129000002_functions.sql and
-- 20261129000003_rls.sql). Run it as one transaction, then deploy the PREVIOUS app version.
--
-- Data: nothing is deleted. The payment_reviews table and its rows are KEPT (an audit trail of
-- payments that were held). Export and drop it manually only if you are sure:
--   drop table public.payment_reviews;
--
-- After running: delete from public._sourcehub_migrations where name = '20261130000008_security_hardening.sql';
-- so the migration can be applied again later (it is written to be re-applicable).

begin;

-- 1. Reviews -----------------------------------------------------------------
drop trigger if exists reviews_guard on public.reviews;
drop policy if exists reviews_admin_update on public.reviews;
drop policy if exists reviews_update_own on public.reviews;

revoke insert (product_id, user_id, reviewer_name, rating, title, body) on public.reviews from authenticated;
revoke update (rating, title, body) on public.reviews from authenticated;
grant insert, update on public.reviews to authenticated;

create policy reviews_update_own on public.reviews for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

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

-- 2. Payments: back to the original mark_order_paid -----------------------------
drop function if exists public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid);
alter function public.mark_order_paid_unchecked(uuid, uuid, text, numeric, text, jsonb, uuid) rename to mark_order_paid;
revoke execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) to service_role;
drop function if exists public.queue_payment_review(uuid, uuid, text, text, numeric, text, text, jsonb);

-- 3. Refunds: original function ---------------------------------------------------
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
revoke execute on function public.mark_order_refunded(uuid, numeric, uuid, text) from public, anon, authenticated;
grant execute on function public.mark_order_refunded(uuid, numeric, uuid, text) to service_role;

notify pgrst, 'reload schema';
commit;
