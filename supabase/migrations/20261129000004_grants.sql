-- Table privileges for the Supabase API roles.
--
-- Some Supabase projects automatically grant anon/authenticated/service_role access to
-- new tables in "public"; newer projects do not. These explicit grants make the result
-- identical everywhere. Row Level Security (previous migration) still decides WHICH
-- rows a role can see; the revokes below remove whole operations the browser must never do.

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;
-- Internal bookkeeping table used by scripts/db-apply.mjs (if present) is never exposed.
do $$ begin
  if to_regclass('public._sourcehub_migrations') is not null then
    revoke all on public._sourcehub_migrations from anon, authenticated;
  end if;
end $$;

-- Writes to server-managed tables are never allowed from the browser roles.
revoke insert, update, delete on public.orders, public.order_items, public.payments, public.payment_events,
  public.coupon_redemptions, public.invoices, public.memberships, public.membership_history, public.entitlements,
  public.licenses, public.license_activations, public.download_logs, public.audit_logs, public.email_logs,
  public.rate_limits, public.newsletter_subscribers, public.product_files
  from anon, authenticated;
revoke select on public.product_files, public.payment_events, public.email_logs, public.rate_limits,
  public.coupons, public.coupon_redemptions, public.newsletter_subscribers from anon;

revoke update on public.profiles from anon, authenticated;
revoke insert, delete on public.profiles from anon, authenticated;
grant update (full_name, phone, avatar_url, billing_address, preferred_language, preferred_currency)
  on public.profiles to authenticated;

revoke insert, update, delete on public.user_roles from anon;

revoke update, delete on public.support_tickets from authenticated;

revoke insert, delete on public.notifications from anon, authenticated;
revoke update on public.notifications from anon, authenticated;
grant update (read_at) on public.notifications to authenticated;

-- Re-assert function privileges (a blanket routine grant must not re-open these).
revoke execute on function public.mark_order_paid(uuid, uuid, text, numeric, text, jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.mark_order_refunded(uuid, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.grant_order_entitlements(uuid) from public, anon, authenticated;
revoke execute on function public.activate_membership(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.claim_guest_orders(uuid) from public, anon, authenticated;
revoke execute on function public.consume_download(uuid, uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
revoke execute on function public.expire_stale_access() from public, anon, authenticated;
revoke execute on function public.current_role_of(uuid) from public, anon, authenticated;
grant execute on function public.is_admin(), public.is_super_admin(), public.has_purchased(uuid) to anon, authenticated;
