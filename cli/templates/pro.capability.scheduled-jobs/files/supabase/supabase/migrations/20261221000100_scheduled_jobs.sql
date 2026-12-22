-- Migration: 20261221000100_scheduled_jobs
--
-- What: enables pg_cron and schedules the retention job, which runs
--   public.purge_expired_operational_rows() at 17 minutes past every hour
--   (expired rate-limit windows and idempotency keys).
--
-- Why: the scheduled-jobs capability. Scheduled work runs in the database, next
--   to the data; `praxiflow add job <name> --schedule "<cron>"` adds more.
--
-- Reversible: yes: a new migration that runs
--   `select cron.unschedule('purge-expired-operational-rows');` (and
--   `drop extension pg_cron;` once no job is left).
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create extension if not exists pg_cron with schema pg_catalog;

grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule(
  'purge-expired-operational-rows',
  '17 * * * *',
  $$select public.purge_expired_operational_rows()$$
);
