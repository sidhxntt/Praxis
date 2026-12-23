-- Migration: 20261221000700_feature_flags
--
-- What: public.feature_flags (key, enabled, description), readable by signed-in
--   users and changed only by operators (service_role, the SQL editor or a
--   migration). Edge Functions read the same flags through _shared/flags.ts,
--   where FEATURE_FLAGS ("name=true,other=false") can override them per environment.
--
-- Why: the feature-flags capability. Flags are data in the database, so the
--   frontend, the functions and the policies see the same value.
--
-- Reversible: yes: a new migration that drops public.feature_flags.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create table public.feature_flags (
  key text primary key constraint feature_flags_key_format check (key ~ '^[a-z][a-z0-9_.-]{0,63}$'),
  enabled boolean not null default false,
  description text not null default '' constraint feature_flags_description_length check (char_length(description) <= 500),
  updated_at timestamptz not null default now()
);

comment on table public.feature_flags is 'Feature flags: read by signed-in users, written by operators only (feature-flags capability).';

alter table public.feature_flags enable row level security;
revoke all on table public.feature_flags from public, anon, authenticated;
grant select on table public.feature_flags to authenticated;

create policy "feature_flags: signed-in users read" on public.feature_flags for select to authenticated using (true);
