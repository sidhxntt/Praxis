-- Scheduled jobs: pg_cron is on, the retention job is scheduled, and clients cannot reach cron.
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

select has_extension('pg_cron', 'pg_cron is enabled');
select is(
  (select schedule from cron.job where jobname = 'purge-expired-operational-rows'),
  '17 * * * *',
  'the retention job runs every hour'
);
select ok(not has_schema_privilege('anon', 'cron', 'usage'), 'anon cannot use the cron schema');
select ok(not has_schema_privilege('authenticated', 'cron', 'usage'), 'authenticated cannot use the cron schema');
select ok(
  (public.purge_expired_operational_rows() ? 'idempotency_keys'),
  'the retention job''s function runs'
);

select * from finish();
rollback;
