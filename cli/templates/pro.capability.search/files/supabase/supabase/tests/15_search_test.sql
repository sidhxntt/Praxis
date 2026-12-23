-- Search: ranked full-text matches over the caller's own documents only.
begin;
create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email, aud, role) values
  ('11111111-1111-4111-8111-111111111111', 'owner@example.com', 'authenticated', 'authenticated'),
  ('22222222-2222-4222-8222-222222222222', 'stranger@example.com', 'authenticated', 'authenticated');

select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'public.documents'::regclass), 'documents has row level security enabled');
select ok(not has_function_privilege('anon', 'public.search_documents(text, integer)', 'execute'), 'anon cannot search');

set local role authenticated;
set local request.jwt.claims to '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
insert into public.documents (title, body) values
  ('Quarterly report', 'Revenue grew in the northern region'),
  ('Holiday plan', 'Visit the northern lakes in spring');

select is((select count(*)::integer from public.search_documents('northern')), 2, 'a word in both bodies finds both');
select is((select title from public.search_documents('report') limit 1), 'Quarterly report', 'a title word ranks its document first');
select is((select count(*)::integer from public.search_documents('"northern lakes"')), 1, 'a quoted phrase matches only that phrase');

set local request.jwt.claims to '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
select is((select count(*)::integer from public.search_documents('northern')), 0, 'a stranger finds none of the owner''s documents');

reset role;
select * from finish();
rollback;
