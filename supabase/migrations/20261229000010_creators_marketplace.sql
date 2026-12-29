-- Creators, digital product uploads, support tips, commissions, and payouts

alter type public.product_status add value if not exists 'pending_review';
alter type public.product_status add value if not exists 'rejected';
alter type public.order_kind add value if not exists 'support';

-- ---------------------------------------------------------------------------
-- Extend profiles for Creator / Member accounts (SupportKori-style onboarding)
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists account_type text not null default 'member' check (account_type in ('member', 'creator')),
  add column if not exists username text,
  add column if not exists bio text,
  add column if not exists cover_url text,
  add column if not exists support_price numeric(12, 2) not null default 50 check (support_price >= 10),
  add column if not exists creator_category text,
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_featured_creator boolean not null default false,
  add column if not exists creator_suspended boolean not null default false,
  add column if not exists commission_rate_override numeric(5, 2) check (commission_rate_override is null or (commission_rate_override >= 0 and commission_rate_override <= 90)),
  add column if not exists social_links jsonb not null default '{}'::jsonb,
  add column if not exists onboarding_completed boolean not null default false;

create unique index if not exists profiles_username_unique_idx
  on public.profiles (lower(username))
  where username is not null;

alter table public.profiles
  drop constraint if exists profiles_username_format_chk;
alter table public.profiles
  add constraint profiles_username_format_chk
  check (username is null or username ~ '^[a-z0-9][a-z0-9_-]{1,30}[a-z0-9]$');

-- ---------------------------------------------------------------------------
-- Extend products & orders for creator submissions and support tips
-- ---------------------------------------------------------------------------
alter table public.products
  add column if not exists rejection_reason text;

create index if not exists products_created_by_idx on public.products (created_by, created_at desc);

alter table public.orders
  add column if not exists creator_id uuid references public.profiles (id) on delete set null,
  add column if not exists support_units int check (support_units is null or support_units > 0),
  add column if not exists supporter_name text,
  add column if not exists supporter_message text;

create index if not exists orders_creator_idx on public.orders (creator_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Creator earnings ledger
-- ---------------------------------------------------------------------------
create table if not exists public.creator_earnings (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  order_item_id uuid references public.order_items (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  earning_type text not null check (earning_type in ('product_sale', 'support_tip')),
  gross_amount numeric(12, 2) not null check (gross_amount >= 0),
  platform_fee_rate numeric(5, 2) not null check (platform_fee_rate >= 0 and platform_fee_rate <= 100),
  platform_fee numeric(12, 2) not null check (platform_fee >= 0),
  net_amount numeric(12, 2) not null check (net_amount >= 0),
  currency text not null default 'BDT',
  status text not null default 'available' check (status in ('available', 'refunded')),
  supporter_name text,
  supporter_message text,
  created_at timestamptz not null default now()
);

create index if not exists creator_earnings_creator_idx on public.creator_earnings (creator_id, created_at desc);
create index if not exists creator_earnings_order_idx on public.creator_earnings (order_id);
create unique index if not exists creator_earnings_dedupe_idx
  on public.creator_earnings (order_id, coalesce(order_item_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Creator payouts / withdrawals
-- ---------------------------------------------------------------------------
create table if not exists public.creator_payouts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'BDT',
  method text not null check (method in ('bkash', 'nagad', 'rocket', 'bank')),
  account_number text not null,
  account_details jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected')),
  reference_id text,
  admin_note text,
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists creator_payouts_creator_idx on public.creator_payouts (creator_id, created_at desc);
create index if not exists creator_payouts_status_idx on public.creator_payouts (status, created_at desc);

drop trigger if exists creator_payouts_updated_at on public.creator_payouts;
create trigger creator_payouts_updated_at before update on public.creator_payouts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Commission & earnings automation on order status transitions
-- ---------------------------------------------------------------------------
create or replace function public.handle_order_creator_earnings()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_global_fee numeric(5, 2) := 10;
  v_setting jsonb;
  v_rate numeric(5, 2);
  v_fee numeric(12, 2);
  v_net numeric(12, 2);
  it record;
begin
  select value into v_setting from public.site_settings where key = 'creator';
  if v_setting is not null and (v_setting ? 'platform_fee_percent') then
    v_global_fee := greatest(0, least(90, coalesce((v_setting ->> 'platform_fee_percent')::numeric, 10)));
  end if;

  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    if new.kind = 'products' then
      for it in
        select oi.id as order_item_id, oi.product_id, oi.line_total, p.created_by as creator_id,
               prof.commission_rate_override
        from public.order_items oi
        join public.products p on p.id = oi.product_id
        join public.profiles prof on prof.id = p.created_by
        where oi.order_id = new.id and p.created_by is not null
      loop
        v_rate := coalesce(it.commission_rate_override, v_global_fee);
        v_fee := round(it.line_total * v_rate / 100.0, 2);
        v_net := greatest(0, it.line_total - v_fee);

        insert into public.creator_earnings (
          creator_id, order_id, order_item_id, product_id, earning_type,
          gross_amount, platform_fee_rate, platform_fee, net_amount, currency, status,
          supporter_name
        ) values (
          it.creator_id, new.id, it.order_item_id, it.product_id, 'product_sale',
          it.line_total, v_rate, v_fee, v_net, new.currency, 'available',
          new.customer_name
        )
        on conflict (order_id, coalesce(order_item_id, '00000000-0000-0000-0000-000000000000'::uuid)) do nothing;
      end loop;
    elsif new.kind = 'support' and new.creator_id is not null then
      select coalesce(commission_rate_override, v_global_fee)
        into v_rate
        from public.profiles where id = new.creator_id;
      v_rate := coalesce(v_rate, v_global_fee);
      v_fee := round(new.total * v_rate / 100.0, 2);
      v_net := greatest(0, new.total - v_fee);

      insert into public.creator_earnings (
        creator_id, order_id, order_item_id, product_id, earning_type,
        gross_amount, platform_fee_rate, platform_fee, net_amount, currency, status,
        supporter_name, supporter_message
      ) values (
        new.creator_id, new.id, null, null, 'support_tip',
        new.total, v_rate, v_fee, v_net, new.currency, 'available',
        coalesce(new.supporter_name, new.customer_name), new.supporter_message
      )
      on conflict (order_id, coalesce(order_item_id, '00000000-0000-0000-0000-000000000000'::uuid)) do nothing;
    end if;
  elsif new.status = 'refunded' and old.status is distinct from 'refunded' then
    update public.creator_earnings
       set status = 'refunded'
     where order_id = new.id and status <> 'refunded';
  end if;

  return new;
end;
$$;

drop trigger if exists on_order_creator_earnings on public.orders;
create trigger on_order_creator_earnings
  after insert or update of status on public.orders
  for each row execute function public.handle_order_creator_earnings();

-- ---------------------------------------------------------------------------
-- Available balance & atomic payout request
-- ---------------------------------------------------------------------------
create or replace function public.creator_available_balance(p_creator uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select
    coalesce((select sum(net_amount) from public.creator_earnings where creator_id = p_creator and status = 'available'), 0)
    - coalesce((select sum(amount) from public.creator_payouts where creator_id = p_creator and status in ('pending', 'approved', 'paid')), 0);
$$;

create or replace function public.request_creator_payout(
  p_creator uuid,
  p_amount numeric,
  p_method text,
  p_account_number text,
  p_details jsonb default '{}'::jsonb
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_avail numeric(12, 2);
  v_min numeric(12, 2) := 500;
  v_setting jsonb;
  v_payout_id uuid;
  v_prof public.profiles%rowtype;
begin
  select * into v_prof from public.profiles where id = p_creator for update;
  if not found or v_prof.status <> 'active' or v_prof.creator_suspended then
    raise exception 'creator_not_active';
  end if;

  select value into v_setting from public.site_settings where key = 'creator';
  if v_setting is not null and (v_setting ? 'min_payout_bdt') then
    v_min := greatest(10, coalesce((v_setting ->> 'min_payout_bdt')::numeric, 500));
  end if;

  if p_amount is null or p_amount < v_min then
    raise exception 'below_minimum_payout';
  end if;

  v_avail := public.creator_available_balance(p_creator);
  if p_amount > v_avail then
    raise exception 'insufficient_balance';
  end if;

  insert into public.creator_payouts (creator_id, amount, currency, method, account_number, account_details, status)
  values (p_creator, round(p_amount, 2), 'BDT', p_method, p_account_number, coalesce(p_details, '{}'::jsonb), 'pending')
  returning id into v_payout_id;

  return v_payout_id;
end;
$$;

revoke execute on function public.creator_available_balance(uuid) from public, anon, authenticated;
grant execute on function public.creator_available_balance(uuid) to service_role;
revoke execute on function public.request_creator_payout(uuid, numeric, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.request_creator_payout(uuid, numeric, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- RLS & Grants
-- ---------------------------------------------------------------------------
alter table public.creator_earnings enable row level security;
alter table public.creator_payouts enable row level security;

drop policy if exists creator_earnings_own on public.creator_earnings;
create policy creator_earnings_own on public.creator_earnings for select
  using (creator_id = auth.uid() or public.is_admin());

drop policy if exists creator_payouts_own on public.creator_payouts;
create policy creator_payouts_own on public.creator_payouts for select
  using (creator_id = auth.uid() or public.is_admin());

grant select on public.creator_earnings to authenticated, service_role;
grant select on public.creator_payouts to authenticated, service_role;
grant all on public.creator_earnings to service_role;
grant all on public.creator_payouts to service_role;

-- Default creator marketplace settings
insert into public.site_settings (key, value) values (
  'creator',
  '{"enabled": true, "platform_fee_percent": 10, "min_payout_bdt": 500, "auto_approve_products": false, "allow_support_tips": true}'::jsonb
) on conflict (key) do nothing;
