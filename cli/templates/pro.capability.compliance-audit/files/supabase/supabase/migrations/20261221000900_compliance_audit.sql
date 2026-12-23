-- Migration: 20261221000900_compliance_audit
--
-- What: private.audit_events, an append-only record of every insert, update
--   and delete on the tables audited with private.enable_audit(table): who
--   (the token's sub claim and the database role), when, which row, and the row before and
--   after. Updates and deletes of audit rows are refused.
--
-- Why: the compliance-audit capability. The audit row is written by a trigger in
--   the same transaction as the change (patterns 1.1, rule 1), so a change cannot
--   happen without its record. praxiflow add resource audits each new table.
--
-- Reversible: yes, but the audit trail is evidence: export it first, then a new
--   migration that drops the triggers (`drop trigger <table>_audit on <table>;`),
--   the functions and private.audit_events.
--
-- Forward-only: never edit this file once it may have been applied anywhere; fix it with a new migration.

create table private.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  -- The signed-in user's id from the token's sub claim (a Supabase Auth uuid, or a
  -- Clerk user id with --auth clerk); null for service_role and pg_cron work.
  actor_id text default (auth.jwt() ->> 'sub'),
  actor_role text not null default current_user,
  table_schema text not null,
  table_name text not null,
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  row_id text,
  old_row jsonb,
  new_row jsonb
);

comment on table private.audit_events is
  'Append-only audit trail written by private.audit_row(). Rows are never updated or deleted.';

create index audit_events_table_occurred_idx on private.audit_events (table_schema, table_name, occurred_at desc);
create index audit_events_actor_idx on private.audit_events (actor_id, occurred_at desc);

alter table private.audit_events enable row level security;
revoke all on table private.audit_events from public, anon, authenticated, service_role;

-- Writes one audit row per changed row. security definer: the audited table's
-- caller has no privilege on private.audit_events.
create function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  insert into private.audit_events (table_schema, table_name, operation, row_id, old_row, new_row)
  values (tg_table_schema, tg_table_name, tg_op, coalesce(v_new, v_old) ->> 'id', v_old, v_new);
  return null;
end;
$$;

revoke all on function private.audit_row() from public, anon, authenticated, service_role;

-- Refuses any change to an audit row: the trail is append-only.
create function private.refuse_audit_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit events are append-only' using errcode = '42501';
end;
$$;

revoke all on function private.refuse_audit_change() from public, anon, authenticated, service_role;

create trigger audit_events_append_only
  before update or delete on private.audit_events
  for each row execute function private.refuse_audit_change();

create trigger audit_events_no_truncate
  before truncate on private.audit_events
  for each statement execute function private.refuse_audit_change();

-- Audits a table: call it in the migration that creates the table.
create function private.enable_audit(p_table regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger %I after insert or update or delete on %s for each row execute function private.audit_row()',
    (select c.relname from pg_catalog.pg_class c where c.oid = p_table) || '_audit',
    p_table
  );
end;
$$;

revoke all on function private.enable_audit(regclass) from public, anon, authenticated, service_role;
