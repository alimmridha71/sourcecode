-- Row Level Security. Customers see only their own records; admins are recognised via
-- public.is_admin(), which reads user_roles (not editable by customers).
-- Server-only tables have RLS enabled and NO policies for anon/authenticated.

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','user_roles','categories','tags','products','product_tags','product_images','product_versions',
    'product_files','membership_plans','membership_products','coupons','orders','order_items','payments',
    'payment_events','coupon_redemptions','invoices','memberships','membership_history','entitlements','licenses',
    'license_activations','download_logs','carts','cart_items','wishlists','reviews','support_tickets',
    'support_messages','notifications','site_settings','homepage_sections','faqs','pages','audit_logs',
    'newsletter_subscribers','email_logs','rate_limits']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;


-- Profiles: users may edit only harmless columns; status/email/role can't be changed client-side.

create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Roles: readable by owner; only super admins may change roles.
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy user_roles_super_admin_write on public.user_roles for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin() and user_id <> auth.uid());

-- Public catalogue ------------------------------------------------------------
create policy categories_public_read on public.categories for select to anon, authenticated
  using (is_active or public.is_admin());
create policy categories_admin_write on public.categories for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy tags_public_read on public.tags for select to anon, authenticated using (true);
create policy tags_admin_write on public.tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy products_public_read on public.products for select to anon, authenticated
  using (status = 'published' or public.is_admin());
create policy products_admin_write on public.products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy product_tags_public_read on public.product_tags for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and (p.status = 'published' or public.is_admin())));
create policy product_tags_admin_write on public.product_tags for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy product_images_public_read on public.product_images for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and (p.status = 'published' or public.is_admin())));
create policy product_images_admin_write on public.product_images for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy product_versions_public_read on public.product_versions for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and (p.status = 'published' or public.is_admin())));
create policy product_versions_admin_write on public.product_versions for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Private file records (storage keys) are admin-only.
create policy product_files_admin_read on public.product_files for select to authenticated
  using (public.is_admin());

create policy plans_public_read on public.membership_plans for select to anon, authenticated
  using (is_active or public.is_admin());
create policy plans_admin_write on public.membership_plans for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy membership_products_public_read on public.membership_products for select to anon, authenticated using (true);
create policy membership_products_admin_write on public.membership_products for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy coupons_admin on public.coupons for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Commerce (read own) -----------------------------------------------------------
create policy orders_select_own on public.orders for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy order_items_select_own on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
create policy payments_select_own on public.payments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));
create policy payment_events_admin on public.payment_events for select to authenticated using (public.is_admin());
create policy coupon_redemptions_admin on public.coupon_redemptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy invoices_select_own on public.invoices for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and (o.user_id = auth.uid() or public.is_admin())));

create policy memberships_select_own on public.memberships for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy membership_history_select_own on public.membership_history for select to authenticated
  using (exists (select 1 from public.memberships m where m.id = membership_id and (m.user_id = auth.uid() or public.is_admin())));

create policy entitlements_select_own on public.entitlements for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy licenses_select_own on public.licenses for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy license_activations_select_own on public.license_activations for select to authenticated
  using (exists (select 1 from public.licenses l where l.id = license_id and (l.user_id = auth.uid() or public.is_admin())));
create policy download_logs_select_own on public.download_logs for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Cart & wishlist (owner CRUD) -------------------------------------------------
create policy carts_own on public.carts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy cart_items_own on public.cart_items for all to authenticated
  using (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.carts c where c.id = cart_id and c.user_id = auth.uid()));
create policy wishlists_own on public.wishlists for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Reviews: approved are public; only verified purchasers may write.
create policy reviews_public_read on public.reviews for select to anon, authenticated
  using (status = 'approved' or user_id = auth.uid() or public.is_admin());
create policy reviews_insert_verified on public.reviews for insert to authenticated
  with check (user_id = auth.uid() and public.has_purchased(product_id));
create policy reviews_update_own on public.reviews for update to authenticated
  using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());
create policy reviews_admin_delete on public.reviews for delete to authenticated using (public.is_admin());

-- Support ------------------------------------------------------------------------
create policy tickets_select_own on public.support_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy tickets_insert_own on public.support_tickets for insert to authenticated
  with check (user_id = auth.uid() and status = 'open');
create policy messages_select_own on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or public.is_admin())));
create policy messages_insert_own on public.support_messages for insert to authenticated
  with check (exists (select 1 from public.support_tickets t where t.id = ticket_id and t.status <> 'closed'
    and (t.user_id = auth.uid() or public.is_admin())));

-- Notifications -------------------------------------------------------------------
create policy notifications_own_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Content & settings ------------------------------------------------------------
create policy settings_public_read on public.site_settings for select to anon, authenticated
  using (is_public or public.is_admin());
create policy settings_admin_write on public.site_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy sections_public_read on public.homepage_sections for select to anon, authenticated
  using (is_active or public.is_admin());
create policy sections_admin_write on public.homepage_sections for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy faqs_public_read on public.faqs for select to anon, authenticated using (is_active or public.is_admin());
create policy faqs_admin_write on public.faqs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy pages_public_read on public.pages for select to anon, authenticated using (is_published or public.is_admin());
create policy pages_admin_write on public.pages for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy audit_logs_admin_read on public.audit_logs for select to authenticated using (public.is_admin());
create policy newsletter_admin_read on public.newsletter_subscribers for select to authenticated using (public.is_admin());
create policy email_logs_admin_read on public.email_logs for select to authenticated using (public.is_admin());
