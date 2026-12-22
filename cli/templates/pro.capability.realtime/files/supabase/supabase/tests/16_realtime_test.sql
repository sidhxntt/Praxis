-- Realtime: public.messages streams through the supabase_realtime publication, with RLS.
begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

select is(
  (select count(*)::integer from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'),
  1,
  'public.messages is in the supabase_realtime publication'
);
select is((select relreplident from pg_catalog.pg_class where oid = 'public.messages'::regclass), 'f'::"char", 'deletes carry the full old row (replica identity full)');
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'public.messages'::regclass), 'messages has row level security enabled');
select ok(not has_table_privilege('anon', 'public.messages', 'select'), 'anon cannot read messages');

select * from finish();
rollback;
