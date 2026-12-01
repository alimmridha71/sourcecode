-- Email delivery tracking + duplicate protection, and scheduled-maintenance run tracking.
-- Re-runnable. Rollback: supabase/rollback/20261201000009_email_and_maintenance.down.sql

-- ---------------------------------------------------------------------------
-- 1. Email logs: exactly-once sending and delivery events (Resend webhooks)
-- ---------------------------------------------------------------------------
alter table public.email_logs add column if not exists dedupe_key text;
alter table public.email_logs add column if not exists delivered_at timestamptz;
alter table public.email_logs add column if not exists last_event text;
alter table public.email_logs add column if not exists last_event_at timestamptz;

alter table public.email_logs drop constraint if exists email_logs_status_check;
alter table public.email_logs add constraint email_logs_status_check
  check (status in ('queued', 'sent', 'failed', 'skipped', 'delivered', 'bounced', 'complained'));

-- One email per business event (e.g. "payment_confirmation:<order id>"); duplicates are refused by the database.
create unique index if not exists email_logs_dedupe_uniq on public.email_logs (dedupe_key) where dedupe_key is not null;
create index if not exists email_logs_provider_idx on public.email_logs (provider_id) where provider_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Scheduled maintenance runs (Cloudflare Cron Trigger → /api/cron/maintenance)
-- ---------------------------------------------------------------------------
create table if not exists public.maintenance_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null check (job ~ '^[a-z_]{3,60}$'),
  run_key text not null,                 -- e.g. the UTC day "2026-12-01": one successful run per job per key
  status text not null check (status in ('running', 'ok', 'failed', 'skipped')),
  attempts int not null default 1,
  details jsonb not null default '{}'::jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (job, run_key)
);
create index if not exists maintenance_runs_recent_idx on public.maintenance_runs (started_at desc);
create index if not exists maintenance_runs_status_idx on public.maintenance_runs (status, started_at desc);

alter table public.maintenance_runs enable row level security;
revoke all on public.maintenance_runs from anon, authenticated;
grant select on public.maintenance_runs to authenticated;
grant all on public.maintenance_runs to service_role;
drop policy if exists maintenance_runs_admin_read on public.maintenance_runs;
create policy maintenance_runs_admin_read on public.maintenance_runs for select to authenticated using (public.is_admin());

-- Old rate-limit windows are useless after a day.
create or replace function public.purge_rate_limits(p_older_than interval default interval '1 day')
returns int language plpgsql security definer set search_path = public as $$
declare v int;
begin
  delete from public.rate_limits where window_start < now() - p_older_than;
  get diagnostics v = row_count;
  return v;
end $$;
revoke execute on function public.purge_rate_limits(interval) from public, anon, authenticated;
grant execute on function public.purge_rate_limits(interval) to service_role;
