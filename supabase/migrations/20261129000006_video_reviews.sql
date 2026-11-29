-- Video reviews / tutorials shown on /reviews (YouTube links managed by admins).

create table public.video_reviews (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 2 and 200),
  description text,
  youtube_id text not null check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  kind text not null default 'review' check (kind in ('review', 'tutorial', 'setup')),
  product_id uuid references public.products (id) on delete set null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index video_reviews_order_idx on public.video_reviews (is_active, sort_order);
create trigger set_updated_at before update on public.video_reviews for each row execute function public.set_updated_at();

alter table public.video_reviews enable row level security;
grant select on public.video_reviews to anon, authenticated;
grant insert, update, delete on public.video_reviews to authenticated;
grant all on public.video_reviews to service_role;

create policy video_reviews_public_read on public.video_reviews for select to anon, authenticated
  using (is_active or public.is_admin());
create policy video_reviews_admin_write on public.video_reviews for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
