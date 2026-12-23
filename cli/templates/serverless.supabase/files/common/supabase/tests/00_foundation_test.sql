-- Foundation suite: the guarantees every table and privileged function relies on.
-- Runs inside one transaction and rolls back, so it leaves no rows behind.
begin;
create extension if not exists pgtap with schema extensions;

select plan(42);

-- ---------------------------------------------------------------------------
-- Row level security on every table clients can reach
-- ---------------------------------------------------------------------------

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'every table in public has row level security enabled'
);

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    where c.relnamespace = 'private'::regnamespace
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'every table in private has row level security enabled'
);

-- ---------------------------------------------------------------------------
-- The private schema is unreachable for client roles
-- ---------------------------------------------------------------------------

select has_table('private', 'rate_limit_windows', 'private.rate_limit_windows exists');
select has_table('private', 'idempotency_keys', 'private.idempotency_keys exists');
select has_table('private', 'operational_policy', 'private.operational_policy exists');

select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon cannot use the private schema');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'authenticated cannot use the private schema');

select is_empty(
  $$
    select c.relname::text || ' / ' || r.rolname::text
    from pg_catalog.pg_class c
    cross join (values ('anon'), ('authenticated')) as r (rolname)
    where c.relnamespace = 'private'::regnamespace
      and c.relkind in ('r', 'p', 'v', 'm')
      and has_table_privilege(r.rolname, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  $$,
  'anon and authenticated hold no privilege on any private table'
);

select is_empty(
  $$
    select c.relname::text
    from pg_catalog.pg_class c
    where c.relnamespace = 'private'::regnamespace
      and c.relkind in ('r', 'p')
      and exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid)
  $$,
  'private tables carry no policies (they are not a client API)'
);

-- ---------------------------------------------------------------------------
-- Privileged functions: service_role only, fixed search_path
-- ---------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'public.take_rate_limit(text, text, integer, integer)', 'execute'), 'anon cannot execute take_rate_limit');
select ok(not has_function_privilege('authenticated', 'public.take_rate_limit(text, text, integer, integer)', 'execute'), 'authenticated cannot execute take_rate_limit');
select ok(has_function_privilege('service_role', 'public.take_rate_limit(text, text, integer, integer)', 'execute'), 'service_role can execute take_rate_limit');

select ok(not has_function_privilege('anon', 'public.idempotency_replay(text, text, text, integer)', 'execute'), 'anon cannot execute idempotency_replay');
select ok(not has_function_privilege('authenticated', 'public.idempotency_replay(text, text, text, integer)', 'execute'), 'authenticated cannot execute idempotency_replay');
select ok(has_function_privilege('service_role', 'public.idempotency_replay(text, text, text, integer)', 'execute'), 'service_role can execute idempotency_replay');

select ok(not has_function_privilege('anon', 'public.idempotency_record(text, text, text, integer, jsonb)', 'execute'), 'anon cannot execute idempotency_record');
select ok(not has_function_privilege('authenticated', 'public.idempotency_record(text, text, text, integer, jsonb)', 'execute'), 'authenticated cannot execute idempotency_record');
select ok(has_function_privilege('service_role', 'public.idempotency_record(text, text, text, integer, jsonb)', 'execute'), 'service_role can execute idempotency_record');

select ok(not has_function_privilege('anon', 'public.purge_expired_operational_rows()', 'execute'), 'anon cannot execute purge_expired_operational_rows');
select ok(not has_function_privilege('authenticated', 'public.purge_expired_operational_rows()', 'execute'), 'authenticated cannot execute purge_expired_operational_rows');

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and not exists (
        select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) as setting
        where setting like 'search_path=%'
      )
  $$,
  'every security definer function in public fixes its search_path'
);

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and has_function_privilege('anon', p.oid, 'execute')
  $$,
  'anon cannot execute any security definer function in public'
);

-- ---------------------------------------------------------------------------
-- Rate limiter: exactly `limit` requests per window, then 429 with Retry-After
-- ---------------------------------------------------------------------------

set local role service_role;

select is(
  (public.take_rate_limit('foundation-test', repeat('a', 64), 60, 3) ->> 'allowed')::boolean,
  true,
  'limiter allows request 1 of 3'
);
select is(
  (public.take_rate_limit('foundation-test', repeat('a', 64), 60, 3) ->> 'remaining')::integer,
  1,
  'limiter allows request 2 of 3 and reports 1 remaining'
);
select is(
  public.take_rate_limit('foundation-test', repeat('a', 64), 60, 3) -> 'allowed',
  'true'::jsonb,
  'limiter allows request 3 of 3'
);
select is(
  public.take_rate_limit('foundation-test', repeat('a', 64), 60, 3) -> 'allowed',
  'false'::jsonb,
  'limiter refuses request 4 in the same window'
);
select ok(
  (public.take_rate_limit('foundation-test', repeat('a', 64), 60, 3) ->> 'retry_after')::integer between 1 and 60,
  'a refused request carries retry_after within the window'
);
select is(
  public.take_rate_limit('foundation-test', repeat('b', 64), 60, 3) -> 'allowed',
  'true'::jsonb,
  'another subject has its own window'
);
select throws_ok(
  $$ select public.take_rate_limit('foundation-test', 'raw-user-id', 60, 3) $$,
  '22023',
  'rate limit subject must be a SHA-256 hex digest',
  'limiter refuses a raw (unhashed) subject'
);

reset role;

select is(
  (select request_count from private.rate_limit_windows
   where policy_key = 'foundation-test' and subject_hash = repeat('a', 64)),
  3,
  'refused requests do not increment the counter past the limit'
);

-- ---------------------------------------------------------------------------
-- Idempotency: a replay returns the first response
-- ---------------------------------------------------------------------------

set local role service_role;

select is(
  public.idempotency_replay('foundation-test', 'key_0123456789abcdef', repeat('1', 64), 3600) ->> 'outcome',
  'claimed',
  'a new key is claimed'
);
select is(
  public.idempotency_replay('foundation-test', 'key_0123456789abcdef', repeat('1', 64), 3600) ->> 'outcome',
  'in_progress',
  'a repeat before the first request finishes is in progress'
);
select ok(
  public.idempotency_record('foundation-test', 'key_0123456789abcdef', repeat('1', 64), 201, '{"id": "first"}'::jsonb),
  'the first response is stored'
);
select is(
  public.idempotency_replay('foundation-test', 'key_0123456789abcdef', repeat('1', 64), 3600),
  '{"outcome": "replay", "status": 201, "body": {"id": "first"}}'::jsonb,
  'an idempotent replay returns the first response'
);
select is(
  public.idempotency_replay('foundation-test', 'key_0123456789abcdef', repeat('2', 64), 3600) ->> 'outcome',
  'conflict',
  'the same key with a different request is a conflict'
);
select throws_ok(
  $$ select public.idempotency_replay('foundation-test', 'short', repeat('1', 64), 3600) $$,
  '22023',
  'invalid idempotency key',
  'keys shorter than 16 characters are refused'
);

select is(
  public.idempotency_replay('foundation-test', 'key_server_error_0001', repeat('3', 64), 3600) ->> 'outcome',
  'claimed',
  'a second key is claimed'
);
select is(
  public.idempotency_record('foundation-test', 'key_server_error_0001', repeat('3', 64), 503, '{}'::jsonb),
  false,
  'a server error is not stored'
);
select is(
  public.idempotency_replay('foundation-test', 'key_server_error_0001', repeat('3', 64), 3600) ->> 'outcome',
  'claimed',
  'after a server error the retry runs again'
);

reset role;

-- ---------------------------------------------------------------------------
-- Operational policy: one row, seeded from operational_policy.json
-- ---------------------------------------------------------------------------

select is((select count(*)::integer from private.operational_policy), 1, 'operational policy is a single row');
select ok(
  (select policy -> 'rateLimits' ? 'health' from private.operational_policy),
  'operational policy defines the health rate limit'
);
select throws_ok(
  $$ insert into private.operational_policy (policy) values ('{}'::jsonb) $$,
  '23505',
  null,
  'a second operational policy row is refused'
);

select * from finish();
rollback;
