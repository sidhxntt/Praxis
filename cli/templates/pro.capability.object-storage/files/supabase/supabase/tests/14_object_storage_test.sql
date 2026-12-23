-- Object storage: the private uploads bucket, its limits and the owner-folder policies.
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

select is((select public from storage.buckets where id = 'uploads'), false, 'the uploads bucket is private');
select is((select file_size_limit from storage.buckets where id = 'uploads'), 10485760::bigint, 'objects are capped at 10 MiB');
select ok((select 'text/plain' = any(allowed_mime_types) and not ('text/html' = any(allowed_mime_types)) from storage.buckets where id = 'uploads'), 'only listed content types are accepted');
select is(
  (select count(*)::integer from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'uploads:%'),
  4,
  'the four owner-folder policies exist'
);
select ok(
  (select bool_and(qual like '%foldername%' or with_check like '%foldername%') from pg_catalog.pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname like 'uploads:%'),
  'every policy checks the owner folder'
);

select * from finish();
rollback;
