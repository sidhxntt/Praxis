-- Background jobs: the queue functions are service_role only, and a job goes queued -> claimed -> done.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select has_extension('pgmq', 'pgmq (Supabase Queues) is enabled');
select ok(not has_function_privilege('anon', 'public.enqueue_job(text, jsonb, integer)', 'execute'), 'anon cannot enqueue');
select ok(not has_function_privilege('authenticated', 'public.enqueue_job(text, jsonb, integer)', 'execute'), 'authenticated cannot enqueue');
select ok(not has_function_privilege('authenticated', 'public.claim_jobs(integer, integer)', 'execute'), 'authenticated cannot claim');
select ok(has_function_privilege('service_role', 'public.finish_job(bigint, text)', 'execute'), 'service_role finishes jobs');

set local role service_role;
select throws_ok($$ select public.enqueue_job('Not A Name') $$, '22023', null, 'a job name is checked');
select ok(public.enqueue_job('ping', '{"n": 1}') > 0, 'a job is queued');
select is((select name from public.claim_jobs(10, 30) limit 1), 'ping', 'the worker claims it');
reset role;
select ok(public.finish_job((select max(msg_id) from pgmq.q_jobs), 'done'), 'a finished job is removed from the queue');

select * from finish();
rollback;
