-- SourceHub core schema
-- Requires Supabase (auth schema with auth.users and auth.uid()).

-- gen_random_uuid() is built into Postgres 13+; no extension required.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.app_role as enum ('customer', 'admin', 'super_admin');
create type public.product_status as enum ('draft', 'published', 'archived');
create type public.order_status as enum ('pending', 'paid', 'failed', 'cancelled', 'refunded', 'partially_refunded');
create type public.order_kind as enum ('products', 'membership');
create type public.payment_status as enum ('initiated', 'pending', 'succeeded', 'failed', 'cancelled', 'refunded');
create type public.entitlement_source as enum ('purchase', 'admin_grant');
create type public.entitlement_status as enum ('active', 'revoked', 'expired');
create type public.license_type as enum ('regular', 'extended', 'developer');
create type public.license_status as enum ('active', 'revoked', 'expired');
create type public.plan_interval as enum ('monthly', 'yearly', 'lifetime');
create type public.membership_status as enum ('active', 'expired', 'cancelled', 'revoked');
create type public.coupon_type as enum ('percentage', 'fixed');
create type public.coupon_scope as enum ('all', 'product', 'category', 'membership');
create type public.review_status as enum ('pending', 'approved', 'rejected');
create type public.ticket_status as enum ('open', 'awaiting_customer', 'awaiting_staff', 'resolved', 'closed');
create type public.ticket_priority as enum ('low', 'normal', 'high', 'urgent');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Users
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  phone text,
  avatar_url text,
  billing_address jsonb not null default '{}'::jsonb,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'bn')),
  preferred_currency text not null default 'BDT' check (preferred_currency in ('BDT', 'USD')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspended_reason text,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_email_idx on public.profiles (lower(email));

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  role public.app_role not null default 'customer',
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete set null,
  name text not null,
  name_bn text,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  icon text,
  image_url text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index categories_parent_idx on public.categories (parent_id, sort_order);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  short_description text not null default '',
  description text not null default '',
  category_id uuid references public.categories (id) on delete set null,
  product_type text not null default 'source-code',
  tech_stack text[] not null default '{}',
  framework_info text,
  features text[] not null default '{}',
  requirements text,
  installation_guide text,
  documentation text,
  included_files text[] not null default '{}',
  demo_url text,
  video_url text,
  thumbnail_url text,
  regular_price numeric(12, 2) not null check (regular_price >= 0),
  sale_price numeric(12, 2) check (sale_price is null or sale_price >= 0),
  effective_price numeric(12, 2) generated always as (coalesce(sale_price, regular_price)) stored,
  license_info text,
  default_license public.license_type not null default 'regular',
  max_activations int not null default 1 check (max_activations >= 0),
  support_duration_months int not null default 6 check (support_duration_months >= 0),
  current_version text not null default '1.0.0',
  status public.product_status not null default 'draft',
  is_featured boolean not null default false,
  is_trending boolean not null default false,
  is_demo boolean not null default false,
  membership_eligible boolean not null default false,
  download_limit int check (download_limit is null or download_limit > 0),
  download_expiry_days int check (download_expiry_days is null or download_expiry_days > 0),
  sales_count int not null default 0,
  rating_avg numeric(3, 2) not null default 0,
  review_count int not null default 0,
  view_count int not null default 0,
  faq jsonb not null default '[]'::jsonb,
  seo_title text,
  seo_description text,
  published_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sale_below_regular check (sale_price is null or sale_price <= regular_price)
);
create index products_status_idx on public.products (status, published_at desc);
create index products_category_idx on public.products (category_id);
create index products_featured_idx on public.products (is_featured) where status = 'published';
create index products_sales_idx on public.products (sales_count desc);
create index products_price_idx on public.products (effective_price);
create index products_title_lower_idx on public.products (lower(title));
create index products_tech_idx on public.products using gin (tech_stack);

create table public.product_tags (
  product_id uuid not null references public.products (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  primary key (product_id, tag_id)
);
create index product_tags_tag_idx on public.product_tags (tag_id);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  url text not null,
  alt text,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.product_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  version text not null,
  changelog text not null default '',
  is_current boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (product_id, version)
);
create unique index product_versions_one_current on public.product_versions (product_id) where is_current;

-- Private files live in the private R2 bucket. storage_key is never exposed to customers.
create table public.product_files (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  version_id uuid references public.product_versions (id) on delete set null,
  storage_key text not null unique,
  file_name text not null,
  file_ext text not null,
  file_size bigint not null check (file_size > 0),
  mime_type text,
  checksum_sha256 text,
  is_active boolean not null default true,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index product_files_product_idx on public.product_files (product_id, is_active);

-- ---------------------------------------------------------------------------
-- Membership
-- ---------------------------------------------------------------------------
create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text not null default '',
  interval public.plan_interval not null,
  duration_days int check (duration_days is null or duration_days > 0),
  price numeric(12, 2) not null check (price >= 0),
  sale_price numeric(12, 2) check (sale_price is null or sale_price >= 0),
  store_discount_percent int not null default 0 check (store_discount_percent between 0 and 90),
  benefits text[] not null default '{}',
  all_eligible_products boolean not null default false,
  daily_download_limit int check (daily_download_limit is null or daily_download_limit > 0),
  total_download_limit int check (total_download_limit is null or total_download_limit > 0),
  renewal_enabled boolean not null default true,
  is_active boolean not null default true,
  is_popular boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lifetime_no_duration check ((interval = 'lifetime' and duration_days is null) or (interval <> 'lifetime' and duration_days is not null))
);

create table public.membership_products (
  plan_id uuid not null references public.membership_plans (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  primary key (plan_id, product_id)
);

-- ---------------------------------------------------------------------------
-- Coupons
-- ---------------------------------------------------------------------------
create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code = upper(code) and length(code) between 3 and 40),
  description text,
  type public.coupon_type not null,
  value numeric(12, 2) not null check (value > 0),
  scope public.coupon_scope not null default 'all',
  product_ids uuid[] not null default '{}',
  category_ids uuid[] not null default '{}',
  min_purchase numeric(12, 2) not null default 0,
  max_discount numeric(12, 2),
  usage_limit int check (usage_limit is null or usage_limit > 0),
  usage_limit_per_user int check (usage_limit_per_user is null or usage_limit_per_user > 0),
  used_count int not null default 0,
  first_order_only boolean not null default false,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pct_le_100 check (type <> 'percentage' or value <= 100)
);

-- ---------------------------------------------------------------------------
-- Orders & payments
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references public.profiles (id) on delete set null,
  kind public.order_kind not null default 'products',
  membership_plan_id uuid references public.membership_plans (id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  billing jsonb not null default '{}'::jsonb,
  currency text not null check (currency in ('BDT', 'USD')),
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount_total numeric(12, 2) not null default 0 check (discount_total >= 0),
  membership_discount numeric(12, 2) not null default 0 check (membership_discount >= 0),
  tax_total numeric(12, 2) not null default 0 check (tax_total >= 0),
  total numeric(12, 2) not null check (total >= 0),
  coupon_id uuid references public.coupons (id) on delete set null,
  coupon_code text,
  status public.order_status not null default 'pending',
  payment_method text not null,
  idempotency_key text not null unique,
  paid_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  admin_note text,
  client_ip text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_email_idx on public.orders (lower(customer_email));

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  membership_plan_id uuid references public.membership_plans (id) on delete set null,
  title text not null,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity int not null default 1 check (quantity between 1 and 20),
  discount numeric(12, 2) not null default 0,
  line_total numeric(12, 2) not null check (line_total >= 0),
  license_type public.license_type not null default 'regular',
  created_at timestamptz not null default now(),
  constraint item_has_target check (product_id is not null or membership_plan_id is not null)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  provider text not null,
  provider_session_id text,
  provider_txn_id text,
  amount numeric(12, 2) not null,
  currency text not null,
  status public.payment_status not null default 'initiated',
  raw_init jsonb,
  raw_verify jsonb,
  failure_reason text,
  verified_at timestamptz,
  refunded_amount numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payments_provider_txn_uniq on public.payments (provider, provider_txn_id) where provider_txn_id is not null;
create unique index payments_provider_session_uniq on public.payments (provider, provider_session_id) where provider_session_id is not null;
create index payments_order_idx on public.payments (order_id);

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references public.payments (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  provider text not null,
  event_id text not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  processed boolean not null default false,
  processed_at timestamptz,
  error text,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

create table public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons (id) on delete cascade,
  order_id uuid not null unique references public.orders (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  email text not null,
  amount numeric(12, 2) not null,
  created_at timestamptz not null default now()
);
create index coupon_redemptions_coupon_idx on public.coupon_redemptions (coupon_id, user_id);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  invoice_number text not null unique,
  issued_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid not null references public.membership_plans (id) on delete restrict,
  order_id uuid references public.orders (id) on delete set null,
  status public.membership_status not null default 'active',
  started_at timestamptz not null default now(),
  expires_at timestamptz,
  auto_renew boolean not null default false,
  cancelled_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  downloads_used int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memberships_user_idx on public.memberships (user_id, status);

create table public.membership_history (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships (id) on delete cascade,
  action text not null,
  previous_expires_at timestamptz,
  new_expires_at timestamptz,
  order_id uuid references public.orders (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Entitlements, licenses & downloads
-- ---------------------------------------------------------------------------
create table public.entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  source public.entitlement_source not null,
  order_id uuid references public.orders (id) on delete set null,
  order_item_id uuid references public.order_items (id) on delete set null,
  status public.entitlement_status not null default 'active',
  download_limit int check (download_limit is null or download_limit > 0),
  downloads_used int not null default 0 check (downloads_used >= 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoke_reason text,
  granted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One entitlement per user+product: duplicate purchases never create duplicate entitlements.
create unique index entitlements_user_product_uniq on public.entitlements (user_id, product_id);
create index entitlements_order_idx on public.entitlements (order_id);

create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid not null unique references public.entitlements (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  license_key text not null unique,
  license_type public.license_type not null default 'regular',
  max_activations int not null default 1,
  status public.license_status not null default 'active',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index licenses_user_idx on public.licenses (user_id);

create table public.license_activations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses (id) on delete cascade,
  domain text not null check (domain ~ '^[a-z0-9.-]+$'),
  activated_at timestamptz not null default now(),
  deactivated_at timestamptz,
  unique (license_id, domain)
);

create table public.download_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  file_id uuid references public.product_files (id) on delete set null,
  entitlement_id uuid references public.entitlements (id) on delete set null,
  membership_id uuid references public.memberships (id) on delete set null,
  access_type text not null check (access_type in ('purchase', 'membership', 'admin_grant', 'admin')),
  ip text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index download_logs_user_idx on public.download_logs (user_id, created_at desc);
create index download_logs_membership_idx on public.download_logs (membership_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Cart & wishlist
-- ---------------------------------------------------------------------------
create table public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  coupon_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  quantity int not null default 1 check (quantity between 1 and 20),
  created_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

create table public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

-- ---------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  reviewer_name text not null,
  rating int not null check (rating between 1 and 5),
  title text,
  body text not null check (length(body) between 3 and 4000),
  status public.review_status not null default 'pending',
  is_demo boolean not null default false,
  admin_response text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index reviews_user_product_uniq on public.reviews (product_id, user_id) where user_id is not null;
create index reviews_product_idx on public.reviews (product_id, status);

-- ---------------------------------------------------------------------------
-- Support
-- ---------------------------------------------------------------------------
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid not null references public.profiles (id) on delete cascade,
  subject text not null check (length(subject) between 3 and 200),
  description text not null check (length(description) between 5 and 10000),
  priority public.ticket_priority not null default 'normal',
  status public.ticket_status not null default 'open',
  order_id uuid references public.orders (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index support_tickets_user_idx on public.support_tickets (user_id, created_at desc);
create index support_tickets_status_idx on public.support_tickets (status, priority);

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  is_staff boolean not null default false,
  body text not null check (length(body) between 1 and 10000),
  attachment_key text,
  attachment_name text,
  created_at timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

-- ---------------------------------------------------------------------------
-- Notifications, content, settings, logs
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.site_settings (
  key text primary key,
  value jsonb not null,
  is_public boolean not null default false,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.homepage_sections (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  type text not null,
  title text,
  subtitle text,
  content jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  sort_order int not null default 0,
  updated_at timestamptz not null default now()
);

create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'general',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  content text not null default '',
  seo_description text,
  is_published boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  status text not null default 'subscribed' check (status in ('subscribed', 'unsubscribed')),
  source text,
  created_at timestamptz not null default now(),
  unsubscribed_at timestamptz
);

create table public.email_logs (
  id uuid primary key default gen_random_uuid(),
  to_email text not null,
  template text not null,
  subject text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  provider_id text,
  error text,
  attempts int not null default 0,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz
);
create index email_logs_status_idx on public.email_logs (status, created_at);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count int not null default 0
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','user_roles','categories','products','membership_plans','coupons','orders',
    'payments','memberships','entitlements','licenses','carts','reviews','support_tickets','faqs','pages']
  loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
