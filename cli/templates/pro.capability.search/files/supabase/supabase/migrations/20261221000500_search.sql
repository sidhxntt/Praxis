-- Migration: 20261221000500_search
--
-- What: public.documents, owned rows with a generated full-text vector (title
--   weighted above body) and a GIN index, and public.search_documents(query),
--   which ranks the caller's matching documents. Row level security applies to
--   the search too (security invoker): a user finds only their own documents.
--
-- Why: the search capability, in Postgres itself (spec 6.4): no second store
--   to keep in step, and the same policies guard reads and searches.
--
-- Reversible: yes: a new migration that runs `drop function public.search_documents(text, integer);`
--   and `drop table public.documents;` (export the rows first).
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null constraint documents_title_length check (char_length(title) between 1 and 255),
  body text not null default '' constraint documents_body_length check (char_length(body) <= 100000),
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') || setweight(to_tsvector('simple', coalesce(body, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.documents is 'Searchable documents, owned by the user who created them (search capability).';

create index documents_search_idx on public.documents using gin (search);
create index documents_owner_created_idx on public.documents (owner_id, created_at desc, id);

alter table public.documents enable row level security;
revoke all on table public.documents from public, anon, authenticated;
grant select, insert, update, delete on table public.documents to authenticated;

create policy "documents: owners read their rows" on public.documents for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "documents: owners create their rows" on public.documents for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "documents: owners update their rows" on public.documents for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "documents: owners delete their rows" on public.documents for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- websearch_to_tsquery accepts what people type ("quoted phrases", -excluded, or).
create function public.search_documents(p_query text, p_limit integer default 20)
returns table (id uuid, title text, rank real)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.title, ts_rank(d.search, query) as rank
  from public.documents d, websearch_to_tsquery('simple', p_query) as query
  where d.search @@ query
  order by rank desc, d.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

comment on function public.search_documents(text, integer) is 'Full-text search over the caller''s documents; row level security applies.';

revoke all on function public.search_documents(text, integer) from public, anon, authenticated, service_role;
grant execute on function public.search_documents(text, integer) to authenticated;
