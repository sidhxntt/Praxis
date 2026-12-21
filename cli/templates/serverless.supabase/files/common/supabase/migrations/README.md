# supabase/migrations

The data contract: forward-only, timestamped SQL that `supabase db push` applies in order.

## What belongs here

- One migration per change, named `<UTC timestamp>_<what>.sql`. Create it with `supabase migration new <name>` (or `praxiflow add migration <name>` once available), never by hand-picking a timestamp.
- A header comment on every migration: what it does, why, and whether it is reversible and how.
- Row level security on every table, **in the migration that creates it**: `alter table … enable row level security;` plus explicit grants. A table that is not a client API gets `revoke all … from public, anon, authenticated;` and no policies, or lives in the `private` schema.
- Policies that read the caller as `(select auth.uid())`, so Postgres evaluates it once per query.
- `security definer` functions with a fixed `search_path` (`set search_path = ''` and qualified names), `revoke all … from public, anon, authenticated;` and a `grant execute` to exactly the roles that need them.
- Realtime membership (`alter publication supabase_realtime add table …`) and Storage buckets with their `storage.objects` policies.

## What does not

- Edits to a migration that may have been applied anywhere. A fix is a new migration.
- Seed or test data (that is `supabase/seed.sql` and `supabase/tests/`).
- Grants to `anon` or `authenticated` on anything in `private`.

## The foundation migration

`20261221000000_foundation.sql` creates the `private` schema with the database-enforced rate limiter (`take_rate_limit`), the idempotency store (`idempotency_replay`, `idempotency_record`), the retention function and the operational policy row. All are `service_role` only. `supabase/tests/00_foundation_test.sql` locks this down.

To change an operational limit, edit `supabase/functions/_shared/operational_policy.json` and add a migration that updates `private.operational_policy` with the same JSON between `$policy$` markers; `supabase/functions/_shared/config_test.ts` fails until both agree.

After any schema change, run `{{packageManager}} run types` (`supabase:types` in a full-stack project) and commit `types/database.ts`; CI fails when it is stale.
