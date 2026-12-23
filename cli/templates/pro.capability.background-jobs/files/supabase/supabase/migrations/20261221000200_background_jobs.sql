-- Migration: 20261221000200_background_jobs
--
-- What: the `jobs` queue (Supabase Queues, pgmq) and three narrow functions the
--   worker uses: public.enqueue_job(name, payload, delay), public.claim_jobs(limit,
--   visibility) and public.finish_job(id, outcome). All service_role only.
--
-- Why: the background-jobs capability. The database records the intent (a queue
--   message) in the same transaction as the change that needs it; the jobs_worker
--   Edge Function does the work and finishes the message by its id, so a retry is
--   safe to repeat (patterns 1.1, rule 3). A message whose visibility timeout runs
--   out is claimed again; after 5 attempts it is archived (pgmq.a_jobs).
--
-- Reversible: yes: a new migration that drops the three functions and runs
--   `select pgmq.drop_queue('jobs');` once the queue is empty.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create extension if not exists pgmq;

select pgmq.create('jobs');

create function public.enqueue_job(p_name text, p_payload jsonb default '{}'::jsonb, p_delay_seconds integer default 0)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_name is null or p_name !~ '^[a-z][a-z0-9_]{0,63}$' then
    raise exception 'job names are lowercase words joined by _' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 65536 then
    raise exception 'a job payload is a JSON object of at most 64 KiB' using errcode = '22023';
  end if;
  if p_delay_seconds is null or p_delay_seconds not between 0 and 86400 then
    raise exception 'a job delay is between 0 and 86400 seconds' using errcode = '22023';
  end if;
  return (select pgmq.send('jobs', jsonb_build_object('name', p_name, 'payload', p_payload), p_delay_seconds));
end;
$$;

comment on function public.enqueue_job(text, jsonb, integer) is 'Queues a job for jobs_worker. service_role only: call it from an RPC, a trigger or a function.';

create function public.claim_jobs(p_limit integer default 10, p_visibility_seconds integer default 60)
returns table (id bigint, attempts integer, name text, payload jsonb)
language sql
volatile
security definer
set search_path = ''
as $$
  select m.msg_id, m.read_ct, m.message ->> 'name', m.message -> 'payload'
  from pgmq.read('jobs', least(greatest(coalesce(p_visibility_seconds, 60), 1), 3600), least(greatest(coalesce(p_limit, 10), 1), 100)) as m;
$$;

comment on function public.claim_jobs(integer, integer) is 'Claims up to p_limit jobs for p_visibility_seconds. service_role only.';

-- outcome: done (delete it), retry (leave it to reappear) or dead (archive it).
create function public.finish_job(p_id bigint, p_outcome text)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_outcome = 'done' then
    return pgmq.delete('jobs', p_id);
  elsif p_outcome = 'dead' then
    return pgmq.archive('jobs', p_id);
  elsif p_outcome = 'retry' then
    return true;
  end if;
  raise exception 'outcome must be done, retry or dead' using errcode = '22023';
end;
$$;

comment on function public.finish_job(bigint, text) is 'Deletes (done) or archives (dead) a claimed job. service_role only.';

revoke all on function public.enqueue_job(text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.claim_jobs(integer, integer) from public, anon, authenticated;
revoke all on function public.finish_job(bigint, text) from public, anon, authenticated;
grant execute on function public.enqueue_job(text, jsonb, integer) to service_role;
grant execute on function public.claim_jobs(integer, integer) to service_role;
grant execute on function public.finish_job(bigint, text) to service_role;
