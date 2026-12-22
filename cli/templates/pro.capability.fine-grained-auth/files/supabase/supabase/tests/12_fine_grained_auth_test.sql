-- Fine-grained auth: the token hook adds roles, has_role reads them, admin_status refuses without them.
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-4111-8111-111111111111', 'admin@example.com', 'authenticated', 'authenticated'),
  ('22222222-2222-4222-8222-222222222222', 'user@example.com', 'authenticated', 'authenticated');
insert into private.user_roles (user_id, role) values ('11111111-1111-4111-8111-111111111111', 'admin');

select ok(not has_table_privilege('authenticated', 'private.user_roles', 'select'), 'users cannot read the role table');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'), 'Supabase Auth can call the hook');
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'), 'users cannot call the hook');
select is(
  public.custom_access_token_hook('{"user_id": "11111111-1111-4111-8111-111111111111", "claims": {"sub": "11111111-1111-4111-8111-111111111111"}}') -> 'claims' -> 'app_roles',
  '["admin"]'::jsonb,
  'the hook adds the user''s roles to the token'
);
select is(
  public.custom_access_token_hook('{"user_id": "22222222-2222-4222-8222-222222222222", "claims": {}}') -> 'claims' -> 'app_roles',
  '[]'::jsonb,
  'a user without roles gets an empty list'
);

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","app_roles":["admin"]}';
select is(public.admin_status() ->> 'status', 'authorized', 'an admin is authorized');
select ok(public.has_role('admin'), 'has_role reads the claim');
set local request.jwt.claims to '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","app_roles":[]}';
select throws_ok($$ select public.admin_status() $$, '42501', 'the admin role is required', 'a user without the role is refused');
reset role;

select * from finish();
rollback;
