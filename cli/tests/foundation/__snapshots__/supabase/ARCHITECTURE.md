# Architecture — shop

The platform dictates this layout. Praxis keeps the same conventions as its server stacks (contracts, typed config, tests, environments, CI, agent files and enforcement) but not the same folders, because the platform decides where functions, schema and migrations live.

This project's backend is Supabase. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

```text
supabase/
├── config.toml         project config + one [functions.<name>] block per function
├── migrations/         forward-only SQL (the data contract), RLS in every table's migration
├── seed.sql            local/dev seed
├── functions/
│   ├── _shared/        config, http, auth, clients, observability, rate_limit, idempotency
│   └── <name>/         index.ts → handler.ts, handler_test.ts, deno.json
└── tests/              pgTAP: 00_foundation_test.sql, NN_<feature>_test.sql
types/database.ts       generated types (committed)
scripts/                verify-secrets.sh, deploy-check.sh
```

## The platform model

1. The database mutation is authoritative. Derived rows (notifications, feed items, audit events) are written by triggers or RPCs in the same transaction as the source write, never by a second client call.
2. Edge Functions are integration adapters: they validate a request, authenticate an external caller, use a provider secret or call one narrow RPC. They never invent a second authorization model or become the only record of a state change.
3. External delivery is not transactional: the database records intent (a row), a webhook or queue hands it to a function, the function calls the provider, and a status webhook updates the row by its provider id.
4. Realtime is a freshness channel, not a source of truth: on reconnect, clients re-read the authorized table.
5. A client retry meets a constraint, an idempotent upsert or a guarded RPC, never a second row.

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `shared` | `supabase/functions/_shared/**` | nothing outside itself |
| `functions` | `supabase/functions/*/**/*` | shared |
| `migrations` | `supabase/migrations/**` | nothing outside itself |
| `tests` | `supabase/tests/**` | anything |
| `config` | `supabase/config.toml`, `supabase/seed.sql` | nothing outside itself |
| `types` | `types/**` | nothing outside itself |
| `tooling` | `scripts/**` | anything |

### Layer `shared`

Code every Edge Function may import: typed config, HTTP helpers and the error envelope, auth verifiers, the two clients, logging, the rate limiter and idempotency. Nothing here imports a function.

- Paths: `supabase/functions/_shared/**`
- May import: nothing outside itself
- Imported by: functions, tests, tooling

Belongs here:

- config.ts, http.ts, auth.ts, clients.ts, observability.ts, rate_limit.ts, idempotency.ts.

Does not belong here:

- Function-specific logic.
- Imports from a function folder.

### Layer `functions`

Edge Functions (Deno), one folder each: index.ts (transport and wiring), handler.ts (logic with injected dependencies), handler_test.ts and deno.json.

- Paths: `supabase/functions/*/**/*`
- May import: shared
- Imported by: tests, tooling
- Generators: `npx praxiflow@2.0.0 add function <name> --auth user|webhook|hook|public|operator`

Belongs here:

- index.ts → handler.ts, handler_test.ts, deno.json.

Does not belong here:

- Importing another function's files.
- Reading Deno.env outside _shared/config.ts.
- A second authorization model: the database (RLS) is the authority.

### Layer `migrations`

Forward-only, timestamped SQL migrations: the data contract. Every table enables RLS in the migration that creates it.

- Paths: `supabase/migrations/**`
- May import: nothing outside itself
- Imported by: tests, tooling
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:text,price:numeric"]`, `npx praxiflow@2.0.0 add rpc <name> --role authenticated|service_role`, `npx praxiflow@2.0.0 add job <name> --schedule "0 3 * * *"`, `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- Tables, constraints, indexes, RLS policies, grants, RPCs, triggers, buckets.

Does not belong here:

- Editing a migration that may have been applied: add a new one.

### Layer `tests`

pgTAP suites: RLS on every table, grants, the rate limiter, idempotency, and one suite per feature.

- Paths: `supabase/tests/**`
- May import: anything
- Imported by: tooling

Belongs here:

- 00_foundation_test.sql and NN_<feature>_test.sql, each inside begin; … rollback;.

Does not belong here:

- Tests that commit.

### Layer `config`

Platform configuration: config.toml (one [functions.<name>] block per function) and the local seed.

- Paths: `supabase/config.toml`, `supabase/seed.sql`
- May import: nothing outside itself
- Imported by: tests, tooling

Belongs here:

- config.toml and seed.sql.

Does not belong here:

- Secrets: config.toml reads them through env(...).

### Layer `types`

Database types generated by supabase gen types, committed; CI fails when stale.

- Paths: `types/**`
- May import: nothing outside itself
- Imported by: tests, tooling

Belongs here:

- database.ts (generated).

Does not belong here:

- Hand edits.

### Layer `tooling`

Operational scripts: the secret preflight and the deploy check.

- Paths: `scripts/**`
- May import: anything
- Imported by: tests

Belongs here:

- verify-secrets.sh, deploy-check.sh.

Does not belong here:

- Scripts that print secret values.

## Dependency rules

1. Each feature lives in `supabase/functions/<feature>/` and has its own `index.ts`.
2. A feature never imports another feature's files.
3. Call order inside a feature: `index.ts` → `handler.ts`. A file imports only the next stage, never an earlier one and never one further down.
4. Every feature has a test (`**/*_test.ts`).
5. Only `supabase/functions/_shared/config.ts` read the environment; everything else receives config.
6. `shared`, `migrations`, `config` and `types` never import from `functions`.

## Stack conventions

- The database mutation is authoritative: derived rows are written by triggers or RPCs in the same transaction.
- Every table enables row level security in the migration that creates it; policies wrap auth.uid() as (select auth.uid()).
- A function with verify_jwt = false calls a verifier from _shared/auth.ts or carries a `// @praxis:public <reason>` marker.
- Never reference the service-role key in frontend code.
- Deploy order is fixed: secrets → migrations (supabase db push) → functions.

## Contracts

| Contract | Path |
| --- | --- |
| migrations | `supabase/migrations` |
| types | `types/database.ts` |
| config | `supabase/config.toml` |
| policyTests | `supabase/tests` |

## Anchors

| File | Anchors |
| --- | --- |
| `supabase/config.toml` | `@praxis:functions` |

## Capabilities

- `scheduled-jobs`
- `object-storage`

## Enforcement

- praxiflow doctor --architecture, supabase db lint and pgTAP checks the layer rules; config: `supabase/config.toml`, written from `praxis.architecture.json`. Run `npm run lint`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, tables without row level security, verify_jwt = false functions without a verifier, the service-role key in frontend code, generated types missing a table, migrations without a header (a warning), and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
