-- ROLLBACK for supabase/migrations/20261201000009_email_and_maintenance.sql
-- Keeps email_logs rows (new columns are dropped); drops the maintenance run history.
-- Roll the CODE back first (new code writes the new columns). Then:
--   delete from public._sourcehub_migrations where name = '20261201000009_email_and_maintenance.sql';
begin;
drop function if exists public.purge_rate_limits(interval);
drop table if exists public.maintenance_runs;
drop index if exists public.email_logs_dedupe_uniq;
drop index if exists public.email_logs_provider_idx;
update public.email_logs set status = 'sent' where status in ('delivered', 'bounced', 'complained');
alter table public.email_logs drop constraint if exists email_logs_status_check;
alter table public.email_logs add constraint email_logs_status_check check (status in ('queued', 'sent', 'failed', 'skipped'));
alter table public.email_logs drop column if exists dedupe_key;
alter table public.email_logs drop column if exists delivered_at;
alter table public.email_logs drop column if exists last_event;
alter table public.email_logs drop column if exists last_event_at;
notify pgrst, 'reload schema';
commit;
