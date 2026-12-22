-- Migration: 20261221000600_realtime
--
-- What: public.messages (owned rows in a room) with row level security, added to
--   the supabase_realtime publication with replica identity full, so inserts,
--   updates and deletes reach subscribed clients that may read the row.
--
-- Why: the realtime capability on Supabase Realtime. Realtime is a freshness
--   channel, not the source of truth (patterns 1.1, rule 4): on reconnect,
--   clients read the table again. Membership is explicit, in a migration (1.3).
--
-- Reversible: yes: a new migration that runs
--   `alter publication supabase_realtime drop table public.messages;` and drops the table.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  room text not null constraint messages_room_format check (room ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  body text not null constraint messages_body_length check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

comment on table public.messages is 'Messages in a room, owned by their author; streamed by Supabase Realtime (realtime capability).';

create index messages_room_created_idx on public.messages (room, created_at desc, id);
create index messages_owner_idx on public.messages (owner_id);

alter table public.messages enable row level security;
revoke all on table public.messages from public, anon, authenticated;
grant select, insert, delete on table public.messages to authenticated;

-- Realtime delivers a change only to subscribers whose policies let them read the row.
create policy "messages: authors read theirs" on public.messages for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy "messages: authors post" on public.messages for insert to authenticated
  with check ((select auth.uid()) = owner_id);
create policy "messages: authors delete theirs" on public.messages for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Deletes carry the old row's columns only with replica identity full.
alter table public.messages replica identity full;
alter publication supabase_realtime add table public.messages;
