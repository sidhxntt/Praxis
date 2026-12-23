-- Feature flags: signed-in users read them; nobody but operators changes them.
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into public.feature_flags (key, enabled, description) values ('new_editor', true, 'The new editor');
insert into auth.users (id, email, aud, role) values ('11111111-1111-4111-8111-111111111111', 'user@example.com', 'authenticated', 'authenticated');

select ok(not has_table_privilege('anon', 'public.feature_flags', 'select'), 'anon cannot read flags');
select ok(not has_table_privilege('authenticated', 'public.feature_flags', 'insert, update, delete'), 'signed-in users cannot change flags');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select is((select enabled from public.feature_flags where key = 'new_editor'), true, 'a signed-in user reads a flag');
select throws_ok($$ update public.feature_flags set enabled = false $$, '42501', null, 'a signed-in user cannot switch a flag');
reset role;

select throws_ok($$ insert into public.feature_flags (key) values ('Bad Key') $$, '23514', null, 'flag keys are lowercase names');

select * from finish();
rollback;
