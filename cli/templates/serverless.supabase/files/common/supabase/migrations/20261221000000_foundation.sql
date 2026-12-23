-- Migration: foundation
--
-- What: creates the `private` schema and the three operational tables every
-- project starts with, plus the narrow functions that use them:
--   * private.rate_limit_windows   fixed-window counters for take_rate_limit()
--   * private.idempotency_keys     stored responses for idempotency_replay() / idempotency_record()
--   * private.operational_policy   one row holding supabase/functions/_shared/operational_policy.json
--   * public.purge_expired_operational_rows() deletes expired counters and keys
--
-- Why: rate limits and idempotency are enforced by the database, so a retry or
-- a burst meets a constraint instead of a second row, and the limits the docs
-- state are the limits the database holds.
--
-- Security: none of these tables is a client API. Each has row level security
-- enabled, no policies and no grants for anon or authenticated (or service_role).
-- The functions are `security definer` with an empty search_path and are
-- executable by service_role only, so only Edge Functions can call them.
--
-- Reversible: yes, while nothing depends on it. Write a new migration that drops
-- the four functions and then `drop schema private cascade;`. Never edit this
-- file once it may have been applied anywhere: migrations are forward-only.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;
alter default privileges in schema private revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Rate limiting: fixed windows keyed by (policy_key, subject_hash, window start)
-- ---------------------------------------------------------------------------

create table private.rate_limit_windows (
  policy_key text not null check (policy_key ~ '^[a-z0-9][a-z0-9_.:-]{0,63}$'),
  -- SHA-256 (hex) of a server secret, the policy key and the subject parts.
  -- Never a raw user id, IP address or phone number.
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  window_seconds integer not null check (window_seconds between 1 and 86400),
  request_count integer not null check (request_count >= 1),
  primary key (policy_key, subject_hash, window_started_at)
);

comment on table private.rate_limit_windows is
  'Fixed-window rate limit counters. Written only by public.take_rate_limit().';

create index rate_limit_windows_started_idx on private.rate_limit_windows (window_started_at);

alter table private.rate_limit_windows enable row level security;
revoke all on table private.rate_limit_windows from public, anon, authenticated, service_role;

create function public.take_rate_limit(
  p_policy_key text,
  p_subject_hash text,
  p_window_seconds integer,
  p_limit integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_window_started_at timestamptz;
  v_count integer;
begin
  if p_policy_key is null or p_policy_key !~ '^[a-z0-9][a-z0-9_.:-]{0,63}$' then
    raise exception 'invalid rate limit policy key' using errcode = '22023';
  end if;
  if p_subject_hash is null or p_subject_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'rate limit subject must be a SHA-256 hex digest' using errcode = '22023';
  end if;
  if p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'rate limit window must be between 1 and 86400 seconds' using errcode = '22023';
  end if;
  if p_limit is null or p_limit not between 1 and 1000000 then
    raise exception 'rate limit must be between 1 and 1000000' using errcode = '22023';
  end if;

  v_window_started_at := to_timestamp(
    floor(extract(epoch from v_now) / p_window_seconds) * p_window_seconds
  );

  -- One statement: the row lock taken by the conflict makes check-and-increment
  -- atomic. A full window updates nothing, so `returning` yields no row.
  insert into private.rate_limit_windows as w
    (policy_key, subject_hash, window_started_at, window_seconds, request_count)
  values (p_policy_key, p_subject_hash, v_window_started_at, p_window_seconds, 1)
  on conflict (policy_key, subject_hash, window_started_at)
  do update set request_count = w.request_count + 1
    where w.request_count < p_limit
  returning w.request_count into v_count;

  if v_count is null then
    return jsonb_build_object(
      'allowed', false,
      'remaining', 0,
      'retry_after', greatest(
        1,
        ceil(extract(epoch from (v_window_started_at + make_interval(secs => p_window_seconds) - v_now)))::integer
      )
    );
  end if;

  return jsonb_build_object('allowed', true, 'remaining', p_limit - v_count, 'retry_after', 0);
end;
$$;

comment on function public.take_rate_limit(text, text, integer, integer) is
  'Counts one request against a fixed window and returns {allowed, remaining, retry_after}. service_role only.';

revoke all on function public.take_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_rate_limit(text, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Idempotency: one stored response per (scope, idempotency_key)
-- ---------------------------------------------------------------------------

create table private.idempotency_keys (
  scope text not null check (scope ~ '^[a-z0-9][a-z0-9_.:-]{0,63}$'),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  -- SHA-256 (hex) of the canonical JSON of the request.
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  response_status integer check (response_status between 100 and 499),
  response_body jsonb check (response_body is null or octet_length(response_body::text) <= 65536),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  expires_at timestamptz not null,
  primary key (scope, idempotency_key),
  check ((completed_at is null) = (response_status is null))
);

comment on table private.idempotency_keys is
  'Idempotency claims and stored responses. Written only by idempotency_replay() and idempotency_record().';

create index idempotency_keys_expires_idx on private.idempotency_keys (expires_at);

alter table private.idempotency_keys enable row level security;
revoke all on table private.idempotency_keys from public, anon, authenticated, service_role;

-- Claims a key or reports what happened to it before. Returns one of:
--   {"outcome": "claimed"}                          run the request, then call idempotency_record()
--   {"outcome": "replay", "status": n, "body": {…}} answer with the stored response
--   {"outcome": "conflict"}                         the key was used for a different request (409)
--   {"outcome": "in_progress"}                      the first request has not finished (409)
create function public.idempotency_replay(
  p_scope text,
  p_key text,
  p_fingerprint text,
  p_ttl_seconds integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_row private.idempotency_keys%rowtype;
begin
  if p_scope is null or p_scope !~ '^[a-z0-9][a-z0-9_.:-]{0,63}$' then
    raise exception 'invalid idempotency scope' using errcode = '22023';
  end if;
  if p_key is null or p_key !~ '^[A-Za-z0-9_-]{16,128}$' then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'idempotency fingerprint must be a SHA-256 hex digest' using errcode = '22023';
  end if;
  if p_ttl_seconds is null or p_ttl_seconds not between 60 and 604800 then
    raise exception 'idempotency ttl must be between 60 and 604800 seconds' using errcode = '22023';
  end if;

  delete from private.idempotency_keys k
  where k.scope = p_scope and k.idempotency_key = p_key and k.expires_at <= now();

  insert into private.idempotency_keys (scope, idempotency_key, request_fingerprint, expires_at)
  values (p_scope, p_key, p_fingerprint, now() + make_interval(secs => p_ttl_seconds))
  on conflict (scope, idempotency_key) do nothing;

  if found then
    return jsonb_build_object('outcome', 'claimed');
  end if;

  select * into v_row
  from private.idempotency_keys k
  where k.scope = p_scope and k.idempotency_key = p_key;

  if v_row.request_fingerprint <> p_fingerprint then
    return jsonb_build_object('outcome', 'conflict');
  end if;
  if v_row.completed_at is null then
    return jsonb_build_object('outcome', 'in_progress');
  end if;
  return jsonb_build_object(
    'outcome', 'replay',
    'status', v_row.response_status,
    'body', v_row.response_body
  );
end;
$$;

comment on function public.idempotency_replay(text, text, text, integer) is
  'Claims an idempotency key or returns the stored response, a conflict or in_progress. service_role only.';

revoke all on function public.idempotency_replay(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.idempotency_replay(text, text, text, integer) to service_role;

-- Stores the response for a claimed key. A server error (status >= 500) is not
-- stored: the claim is released so the client's retry runs the request again.
-- Returns true when the response was stored.
create function public.idempotency_record(
  p_scope text,
  p_key text,
  p_fingerprint text,
  p_status integer,
  p_body jsonb
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not between 100 and 599 then
    raise exception 'invalid response status' using errcode = '22023';
  end if;

  if p_status >= 500 then
    delete from private.idempotency_keys k
    where k.scope = p_scope
      and k.idempotency_key = p_key
      and k.request_fingerprint = p_fingerprint
      and k.completed_at is null;
    return false;
  end if;

  update private.idempotency_keys k
  set response_status = p_status,
      response_body = p_body,
      completed_at = now()
  where k.scope = p_scope
    and k.idempotency_key = p_key
    and k.request_fingerprint = p_fingerprint
    and k.completed_at is null;

  if not found then
    raise exception 'no open idempotency claim for this key' using errcode = 'P0002';
  end if;
  return true;
end;
$$;

comment on function public.idempotency_record(text, text, text, integer, jsonb) is
  'Stores the response for a claimed idempotency key (or releases it on a 5xx). service_role only.';

revoke all on function public.idempotency_record(text, text, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.idempotency_record(text, text, text, integer, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Operational policy: the checked-in limits, as data
-- ---------------------------------------------------------------------------

create table private.operational_policy (
  id boolean primary key default true check (id),
  policy jsonb not null check (jsonb_typeof(policy) = 'object'),
  updated_at timestamptz not null default now()
);

comment on table private.operational_policy is
  'Singleton copy of supabase/functions/_shared/operational_policy.json. Change both in one new migration.';

alter table private.operational_policy enable row level security;
revoke all on table private.operational_policy from public, anon, authenticated, service_role;

-- The JSON between the $policy$ markers must equal operational_policy.json;
-- supabase/functions/_shared/config_test.ts fails when they differ. To change a
-- limit, edit the JSON file and add a migration that runs
--   update private.operational_policy set policy = $policy${…}$policy$::jsonb, updated_at = now();
insert into private.operational_policy (policy) values ($policy${
  "version": 1,
  "rateLimits": {
    "health": { "windowSeconds": 60, "limit": 120 }
  },
  "idempotency": { "ttlSeconds": 86400 },
  "requestBody": { "maxBytes": 65536 }
}$policy$::jsonb);

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------

-- Deletes finished rate-limit windows and expired idempotency keys. Schedule it
-- with pg_cron when scheduled jobs are enabled (docs/operations/manual-setup.md);
-- otherwise run it from an operator function or the SQL editor.
create function public.purge_expired_operational_rows()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_windows integer;
  v_keys integer;
begin
  delete from private.rate_limit_windows w
  where w.window_started_at + make_interval(secs => w.window_seconds) < now();
  get diagnostics v_windows = row_count;

  delete from private.idempotency_keys k
  where k.expires_at <= now();
  get diagnostics v_keys = row_count;

  return jsonb_build_object('rate_limit_windows', v_windows, 'idempotency_keys', v_keys);
end;
$$;

comment on function public.purge_expired_operational_rows() is
  'Deletes expired rate-limit windows and idempotency keys. service_role only.';

revoke all on function public.purge_expired_operational_rows() from public, anon, authenticated;
grant execute on function public.purge_expired_operational_rows() to service_role;
