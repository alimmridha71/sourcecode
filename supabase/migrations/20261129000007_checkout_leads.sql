-- Incomplete orders tracker: details a buyer typed at checkout before paying.
-- Rows are written only by the server (service role). Admins read/update them.
-- A lead becomes "converted" automatically when any matching order is paid.

create type public.lead_status as enum ('incomplete', 'contacted', 'converted', 'lost');

create table public.checkout_leads (
  id uuid primary key default gen_random_uuid(),
  session_key text not null unique,
  user_id uuid references public.profiles (id) on delete set null,
  name text check (length(name) <= 200),
  email text check (length(email) <= 254),
  phone text check (length(phone) <= 40),
  phone_key text, -- last 10 digits, used to match orders (+8801712… == 01712…)
  items jsonb not null default '[]'::jsonb, -- [{title, slug, price, quantity}] priced on the server
  total numeric(12, 2) not null default 0 check (total >= 0),
  currency text not null default 'BDT' check (currency in ('BDT', 'USD')),
  plan_slug text,
  status public.lead_status not null default 'incomplete',
  order_id uuid references public.orders (id) on delete set null,
  note text check (length(note) <= 2000),
  contacted_at timestamptz,
  converted_at timestamptz,
  webhook_sent_at timestamptz,
  ip text,
  user_agent text,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index checkout_leads_status_idx on public.checkout_leads (status, last_activity_at desc);
create index checkout_leads_email_idx on public.checkout_leads (lower(email));
create index checkout_leads_phone_idx on public.checkout_leads (phone_key);
create trigger set_updated_at before update on public.checkout_leads for each row execute function public.set_updated_at();

alter table public.checkout_leads enable row level security;
grant select, update, delete on public.checkout_leads to authenticated;
grant all on public.checkout_leads to service_role;
create policy checkout_leads_admin on public.checkout_leads for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.phone_key(p text)
returns text language sql immutable as $$
  select case when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 10
    then right(regexp_replace(p, '\D', '', 'g'), 10) end
$$;

-- When an order is paid, every open lead with the same email, phone, account or order converts.
create or replace function public.convert_checkout_leads()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    update public.checkout_leads l
       set status = 'converted', converted_at = now(), order_id = new.id
     where l.status in ('incomplete', 'contacted')
       and (l.order_id = new.id
         or (l.email is not null and lower(l.email) = lower(new.customer_email))
         or (l.phone_key is not null and l.phone_key = public.phone_key(new.customer_phone))
         or (l.user_id is not null and l.user_id = new.user_id));
  end if;
  return new;
end $$;
revoke execute on function public.convert_checkout_leads() from public, anon, authenticated;

create trigger orders_convert_leads after update of status on public.orders
  for each row execute function public.convert_checkout_leads();
