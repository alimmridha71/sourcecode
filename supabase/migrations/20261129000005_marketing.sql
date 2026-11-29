-- Marketing features: per-product sale end date (real countdowns) and view counting.

alter table public.products add column if not exists sale_ends_at timestamptz;

-- Called by the server (after its own per-IP rate limit) when a product page is viewed.
create or replace function public.record_product_view(p_product uuid)
returns void language sql security definer set search_path = public as $$
  update public.products set view_count = view_count + 1 where id = p_product and status = 'published';
$$;

revoke execute on function public.record_product_view(uuid) from public, anon, authenticated;
grant execute on function public.record_product_view(uuid) to service_role;
