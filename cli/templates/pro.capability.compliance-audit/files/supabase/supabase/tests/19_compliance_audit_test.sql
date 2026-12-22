-- Compliance audit: changes to an audited table write audit rows, which clients cannot read and nobody can change.
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

select has_table('private', 'audit_events', 'private.audit_events exists');
select ok(not has_table_privilege('authenticated', 'private.audit_events', 'select'), 'authenticated cannot read the audit trail');
select ok(not has_table_privilege('anon', 'private.audit_events', 'select'), 'anon cannot read the audit trail');
select ok(not has_function_privilege('authenticated', 'private.enable_audit(regclass)', 'execute'), 'clients cannot change what is audited');

create table public.audit_probe (id uuid primary key default gen_random_uuid(), note text);
alter table public.audit_probe enable row level security;
do $$ begin perform private.enable_audit('public.audit_probe'); end $$;

insert into public.audit_probe (note) values ('first');
update public.audit_probe set note = 'second';
delete from public.audit_probe;

select is(
  (select array_agg(operation order by id) from private.audit_events where table_name = 'audit_probe'),
  array['INSERT', 'UPDATE', 'DELETE'],
  'each change writes one audit row, in order'
);
select is(
  (select old_row ->> 'note' || ' -> ' || (new_row ->> 'note') from private.audit_events where table_name = 'audit_probe' and operation = 'UPDATE'),
  'first -> second',
  'an update records the row before and after'
);
select throws_ok(
  $$ update private.audit_events set operation = 'INSERT' where table_name = 'audit_probe' $$,
  '42501',
  'audit events are append-only',
  'an audit row cannot be changed'
);
select throws_ok(
  $$ delete from private.audit_events where table_name = 'audit_probe' $$,
  '42501',
  'audit events are append-only',
  'an audit row cannot be deleted'
);
select throws_ok($$ truncate private.audit_events $$, '42501', 'audit events are append-only', 'the trail cannot be truncated');

select * from finish();
rollback;
