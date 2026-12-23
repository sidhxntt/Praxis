# Serverless reference patterns: Supabase from production, Convex to match

**Status:** approved direction (D13 in the architecture foundation spec)
**Written:** 21 December 2026
**Parent:** `2026-12-21-praxis-2-architecture-foundation.md`, section 6
**Used in:** phase 4 (`serverless.supabase`, `serverless.convex`)

---

## 0. Where this comes from

The owner runs a Supabase backend in production: a mobile social and events app with about 190 forward-only migrations, 19 Edge Functions, 45 pgTAP suites, Deno handler tests, Auth hooks, Storage buckets, Realtime, database webhooks, payments and WhatsApp/FCM delivery. Its patterns are proven under real traffic, App Store review and a security audit. Section 1 extracts those patterns into the contract for `serverless.supabase`. Section 2 lists what that backend does that Praxis must **not** copy. Section 3 builds Convex as a one-to-one mirror of the Supabase template.

Nothing in this document names that project's provider accounts, project refs or secrets, and nothing in the template may. The generated project carries only the patterns.

The rule from section 6.3 of the parent spec still applies: verify every Supabase and Convex command, flag and API against current documentation on the day it is implemented, and pin CLI and library versions.

---

## 1. Supabase: the contract

### 1.1 The architectural model

The database is the backend. Everything else is an adapter around it.

```text
Client writes ──► PostgREST ──► table grants + RLS + constraints
                                        │
                                   RPC / trigger
                                        │
                     ┌──────────────────┴──────────────────┐
                     ▼                                     ▼
             authoritative tables                    derived rows
                     │                        (notifications, feed, audit)
                     └───────────────► Realtime ◄──────────┘

Public / provider / privileged work ──► Edge Function ──► narrow RPC or provider API
```

Rules the generated `ARCHITECTURE.md` states and the template follows:

1. **The database mutation is authoritative.** Derived rows (notifications, feed items, audit events) are written by triggers or RPCs **in the same transaction** as the source write, never by a second client call afterwards.
2. **Edge Functions are integration adapters.** A function may validate an HTTP request, authenticate an external caller, use a provider secret, render a public response, or call one narrow RPC. It must not invent a second authorization model or become the only record of a state change.
3. **External delivery is not transactional.** The database records intent (a row); a database webhook or queue hands it to a function; the function calls the provider; a status webhook updates the existing row by its provider id. A retry operates on that durable id and is safe to repeat.
4. **Realtime is a freshness channel, not a source of truth.** On reconnect, clients re-read the authorized table.
5. **A client retry meets a constraint, an idempotent upsert or a guarded RPC**, never a second row.

### 1.2 Layout

```text
supabase/
├── config.toml                     project config + one [functions.<name>] block per function
├── migrations/                     forward-only, timestamped SQL (the data contract)
├── seed.sql                        local/dev seed only (seed-data)
├── functions/
│   ├── _shared/                    code every function may import; nothing here imports a function
│   │   ├── config.ts               typed env access: requireEnv(), feature gates, fail with the key name
│   │   ├── http.ts                 json(), error envelope, method guard, CORS from an allow-list
│   │   ├── auth.ts                 callerFromJwt(), verifyWebhookSecret(), verifyStandardWebhook()
│   │   ├── clients.ts              userClient(req) and serviceClient(): the two-identity pattern
│   │   ├── observability.ts        structured log envelope, request id, elapsed time, redaction
│   │   ├── rate_limit.ts           hashed-subject, database-enforced limiter (calls take_rate_limit)
│   │   └── idempotency.ts          key validation, canonical request fingerprint
│   └── <name>/
│       ├── index.ts                transport only: method/auth/parse, call handler, map result; serve() behind import.meta.main
│       ├── handler.ts              logic with injected dependencies; no Deno.serve, no global env reads
│       ├── handler_test.ts         Deno tests; network stubbed through an injected fetch
│       └── deno.json               per-function import map (the runtime uses this one)
├── tests/
│   ├── README.md                   how to run, what each file locks down
│   ├── 00_foundation_test.sql      RLS on every table, grants, rate limit, idempotency, locked helpers
│   └── NN_<feature>_test.sql       one per feature; begin; plan(n); …; finish(); rollback;
├── .env.example                    committed; the only env file with comments; names and guidance, never values
├── .env.development.local          gitignored; local stack
└── .env.production.local           gitignored; source for secret sync
deno.json                           root: lint, fmt, test for CI (not the runtime import map)
scripts/
├── verify-secrets.sh               every Deno.env.get name in functions exists in the target project (names only)
└── deploy-check.sh                 dry run: login, pending migrations, missing secrets; changes nothing
types/database.ts                   supabase gen types output, committed; CI fails when stale
```

The folder notes (parent spec 10.5) go in `supabase/migrations/`, `supabase/functions/` and `supabase/functions/_shared/`.

### 1.3 Migrations

- **Forward-only.** Never edit a migration that may have been applied anywhere. A fix is a new migration.
- **Header on every migration:** what it does, why, and whether it is reversible and how. `praxiflow add migration` writes the header; `doctor --architecture` warns on a migration without one.
- **RLS on every table, in the migration that creates it.** `alter table … enable row level security;` plus explicit grants. A table that is not a client API gets `revoke all … from public, anon, authenticated;` and no policies.
- **Policies wrap `auth.uid()` as `(select auth.uid())`** so Postgres evaluates it once per query, not per row.
- **Policy helpers that read other RLS tables are `security definer`, `stable`, with `set search_path = public`** (or an empty search path with qualified names), to avoid policy recursion.
- **`security definer` functions are capabilities, not permission fixes.** Each one has a fixed `search_path`, checks its caller or is internal-only, and has narrow grants: `revoke all on function … from public, anon, authenticated;` then `grant execute … to` exactly the roles that need it (`service_role` for function-only RPCs).
- **Realtime membership is explicit.** A table joins `supabase_realtime` in a migration, with `replica identity full` when deletes must reach clients.
- **Storage buckets are created in migrations**, with a size cap, a MIME allow-list and `storage.objects` policies (owner-folder writes by default). A public bucket allows public reads only.
- **Operational limits as data.** Rate-limit windows and caps, upload caps and retention live in one checked-in policy file and in a private singleton table seeded from it, so the database enforces the same numbers the docs state.

### 1.4 Edge Functions

- **Auth mode is explicit per function** in `config.toml`, with a comment saying why:

  | Caller | `verify_jwt` | How the function authenticates |
  |---|---|---|
  | signed-in user | `true` | the platform verifies the JWT; the function resolves the caller with `auth.getUser()` |
  | database webhook | `false` | a shared header secret, compared in constant time |
  | Supabase Auth hook | `false` | Standard Webhooks signature |
  | third-party webhook that cannot send headers | `false` | a URL secret, compared in constant time |
  | operator-only (broadcasts, backfills) | `false` | bearer equals the service-role key; dry run by default |
  | anonymous public page or form | `false` | none, but rate-limited per IP and per target, and writes go through one restricted RPC |

  `verify_jwt = false` never means unauthenticated by accident: `doctor --architecture` fails a function with `verify_jwt = false` whose `index.ts` does not call one of the `_shared/auth.ts` verifiers or carry a `// @praxis:public` marker with a reason.

- **Two identities.** Resolve the caller with a client built from the anon key and the caller's `Authorization` header; only then use the service-role client, for the single privileged step. Never trust a user id from the body.
- **`index.ts` / `handler.ts` split.** `index.ts` reads env through `_shared/config.ts` and wires dependencies; `handler.ts` takes them as arguments. `serve()` runs only under `import.meta.main`, so tests import the handler without starting a server.
- **Validate before work.** Method, content type, body shape and size are checked before any database or provider call.
- **One error envelope**, the same shape as the server stacks (parent spec 5.5), with `requestId`. No stack traces in responses.
- **Structured logs.** One JSON line per outcome with a fixed schema key, `fn`, `event`, `requestId` and `elapsedMs`. Never tokens, keys, raw phone numbers, message bodies or provider payloads.
- **Feature gates.** A delivery channel is live only when its gate variable is exactly `"true"` **and** every variable it needs is set. When a provider key is absent in development, the function logs what it would have sent and sends nothing.
- **Bounded retries** with backoff on transient provider failures; never an unbounded loop.

### 1.5 Rate limiting and idempotency (database-enforced)

Both ship in the foundation migration, so every project has them from the first commit.

- **Rate limit:** a private table of fixed-window counters keyed by `(policy_key, subject_hash, window_started_at)` and a `take_rate_limit(policy_key, subject_hash, window_seconds, limit)` function that increments atomically with `insert … on conflict do update … where count < limit` and returns `{allowed, remaining, retry_after}`. Subjects are SHA-256 hashes of a server secret plus the policy key plus the parts (user id, IP, target id), never raw identifiers. Execute is granted to `service_role` only. Functions answer `429` with `Retry-After`.
- **Idempotency:** a private table keyed by `(scope, idempotency_key)` storing the request fingerprint (SHA-256 of canonical JSON), the response status and body, and an expiry. A repeat with the same fingerprint returns the stored response; a repeat with a different fingerprint answers `409`. Keys must match `^[A-Za-z0-9_-]{16,128}$`. A retention job (`pg_cron`, when `scheduled-jobs` is selected; otherwise documented) deletes expired rows.
- pgTAP asserts: the tables exist, `anon` and `authenticated` cannot select them or execute the functions, the limiter allows exactly `limit` requests per window, and an idempotent replay returns the first response.

### 1.6 Tests

- **pgTAP** in `supabase/tests/`, every file inside `begin; … rollback;`. RLS is exercised as a real role: `set local role authenticated; set local request.jwt.claims = '{"sub":"…"}';`, then `reset role` for fixtures and verification. Function lockdown is asserted with `has_function_privilege(...)`, not by calling and catching (some local Postgres images crash on an execute-permission denial).
- **The foundation suite checks every table in `public`**: RLS enabled, and either a policy test exists or the table is listed as private (no client grants). `praxiflow add resource` adds the matching feature suite.
- **Deno tests** beside each function, with `fetch` stubbed, covering method guard, auth failure, config missing, validation failure, success and provider failure.
- `supabase db lint` and the security and performance advisors (where the CLI exposes them) run in CI.

### 1.7 Environments, secrets and deploys

- **One committed `.env.example`**, the only env file with comments: for each key, what it is, whether it differs between development and production, and how to mint it. Real files are `.env.<env>.local` and gitignored.
- **Secret preflight:** a script lists every `Deno.env.get("…")` name used by non-test function code and compares it with `supabase secrets list` for the target project. It compares **names only** and never prints a value. `verify` runs it when a project is linked.
- **Deploy order is fixed:** secrets → migrations (`supabase db push`) → functions. A function deployed before its secrets or tables looks healthy and then fails at runtime.
- **`deploy-check`** dry-runs the same sequence: login, pending migrations, missing secrets, and states that nothing was changed.
- **Dashboard-only configuration** (database webhooks in hosted projects, Auth hooks, provider consoles) is listed in a generated `docs/operations/manual-setup.md` checklist, because code cannot create it. Locally, the same wiring is installed by SQL snippets or `config.toml` blocks that read secrets through `env(...)`.
- **CI deploy** runs on `main` with a project access token and database password from repository secrets, in the order above.

### 1.8 Local stack and command surface

- `config.toml` disables services the project does not use locally (for example analytics) so `supabase start` stays reliable, and documents each local-only block.
- Root `package.json` scripts (the parent spec's root-command rule) are the command surface: `dev` (start the stack and serve functions), `test` (pgTAP + Deno), `lint` (`deno lint`, `deno fmt --check`, `supabase db lint`), `types` (regenerate `types/database.ts`), `verify`, `deploy:check`, `deploy`.
- CI starts only the containers the tests need (`supabase start -x …`), because migrations may touch Auth, Storage and Realtime schemas while the suite talks to Postgres directly.

### 1.9 Generators

| Command | Writes |
|---|---|
| `add resource <name> --fields …` | a migration (table, constraints, indexes, RLS on, owner policies with `(select auth.uid())`, grants, `updated_at` trigger), a pgTAP suite (owner can CRUD, stranger cannot, anon cannot), regenerated types, an entry in the architecture record |
| `add function <name> --auth user\|webhook\|hook\|public\|operator` | `index.ts`, `handler.ts`, `handler_test.ts`, `deno.json`, the `config.toml` block with the matching `verify_jwt` and comment, the env names in `.env.example` |
| `add rpc <name> --role authenticated\|service_role` | a migration with a `security definer` function, fixed `search_path`, revoke/grant pair, and a pgTAP privilege test |
| `add migration <name>` | an empty migration with the header |

`add endpoint` maps to `add function`; `add job` maps to a `pg_cron` schedule calling an RPC or a function (requires `scheduled-jobs`).

### 1.10 `verify` on Supabase

1. Static: `deno fmt --check`, `deno lint`, type check, `supabase db lint`, the architecture checks (RLS on every table, `verify_jwt = false` justified, no service-role key or `SUPABASE_SERVICE_ROLE_KEY` reference in frontend code, migration headers, types not stale), `doctor`.
2. Tests: Deno tests, then `supabase start` + `supabase test db`.
3. Runtime (unless `--fast`): serve functions locally, call each function's health or method guard, run the rate-limit and idempotency probes, tear down.

---

## 2. What not to copy

The production backend predates some Praxis guarantees. The template does better in these places:

| Production backend | Praxis template |
|---|---|
| Actions pinned by tag (`actions/checkout@v4`); Supabase CLI `version: latest` | actions pinned by SHA; CLI version pinned; Dependabot for both |
| Remote URL imports (`esm.sh`, `deno.land/std@…`) | `npm:` and `jsr:` specifiers with exact versions and a committed `deno.lock` |
| `Access-Control-Allow-Origin: *` in functions | CORS from an allow-list in config; empty means none |
| Error bodies as `{ "error": "code" }` | the shared error envelope with `requestId` |
| Some functions log raw ids with ad hoc `console.error` | every log goes through `_shared/observability.ts`, with redaction |
| No Gitleaks, no generated types check in CI | Gitleaks, stale-types check, `supabase db lint`, `praxiflow doctor` |
| Deploys run by hand from a Makefile | CI deploy on `main` in the fixed order, plus the manual checklist for dashboard-only steps |
| Domain-specific readiness scripts and policy JSON | the generic parts only: secret preflight, deploy check, operational limits as data |

---

## 3. Convex: implemented the way the Supabase template is

The owner has no Convex system in production. **Convex is built as a one-to-one mirror of section 1**: the same layers, the same `_shared/` files with the same names and jobs, the same transport/handler split, the same auth modes, the same database-enforced rate limit and idempotency, the same env files, secret preflight, deploy check, manual-setup checklist, root scripts, generators and `verify` steps. Where Convex's model differs, the mirror keeps the *rule* and changes only the mechanism. Convex mutations are transactions, which makes rule 1.1.1 direct.

### 3.1 The architectural model (mirrors 1.1)

```text
Client ──► public query / mutation ──► validators + auth helper ──► handler.ts (ctx.db)
                                                    │
                                    same mutation (one transaction)
                                                    │
                       ┌────────────────────────────┴───────────────┐
                       ▼                                            ▼
               authoritative tables                          derived rows
                       │                                 (notifications, feed, audit)
                       └──────────► reactive queries ◄──────────────┘

Provider / webhook / privileged work ──► action or httpAction ──► internal mutation or provider API
```

The five rules of 1.1 apply unchanged, read as: derived rows are written by the **same mutation**; actions and HTTP actions are adapters that change state only through internal mutations; delivery is `row → ctx.scheduler.runAfter → internal action → status httpAction that updates the row by provider id`; reactive queries are the freshness channel; a retry meets a unique index check, an idempotency key or a guarded internal mutation.

### 3.2 Layout (mirrors 1.2)

```text
convex/
├── schema.ts                       tables, indexes, validators (the data contract; mirrors migrations/)
├── _shared/                        same files and jobs as supabase/functions/_shared/
│   ├── config.ts                   typed env access: requireEnv(), feature gates, fail with the key name
│   ├── http.ts                     json(), error envelope, method guard, CORS allow-list (for httpAction)
│   ├── auth.ts                     requireUser(ctx), requireRole(ctx, role), verifyWebhookSecret(), verifyStandardWebhook()
│   ├── errors.ts                   AppError → ConvexError carrying the envelope's code/status/details
│   ├── observability.ts            the same log envelope (schema key, fn, event, requestId, elapsedMs), redaction
│   ├── rateLimit.ts                hashed subject + takeRateLimit internal mutation
│   └── idempotency.ts              key validation, canonical fingerprint, replay/conflict
├── <feature>/
│   ├── queries.ts                  transport: public reads; args + returns validators; auth helper first
│   ├── mutations.ts                transport: public writes; same rules; idempotency key on retryable writes
│   ├── actions.ts                  transport: provider calls; state changes only via internal mutations
│   ├── internal.ts                 internalQuery / internalMutation / internalAction (the "service role" surface)
│   ├── handler.ts                  logic; the only ctx.db access for this feature (mirrors handler.ts)
│   └── handler.test.ts             convex-test + Vitest (mirrors handler_test.ts)
├── http.ts                         httpAction routes: /health, webhooks (verifier first)
├── crons.ts                        scheduled work (mirrors pg_cron)
├── auth.config.ts
└── _generated/                     Convex-owned (framework rewrite, rule "owned")
tests/
├── README.md
└── foundation.test.ts              mirrors 00_foundation_test.sql
.env.example                        committed; the only env file with comments
.env.development.local / .env.production.local   gitignored
scripts/verify-secrets.sh           process.env.X names in convex/ vs `npx convex env list` names (names only)
scripts/deploy-check.sh             login/deploy key, schema push dry run where available, missing env names; changes nothing
docs/operations/manual-setup.md     auth provider, webhook URLs, deploy key
```

### 3.3 Auth modes (mirrors the 1.4 table)

Every public function, action and HTTP route carries a `// @praxis:auth <mode>` comment directly above it. `doctor --architecture` reads it and fails when it is missing or does not match the code.

| Caller | Marker | How the function authenticates |
|---|---|---|
| signed-in user | `@praxis:auth user` | `requireUser(ctx)` is the first call |
| database-driven delivery | (none needed) | internal functions are unreachable from clients |
| provider webhook | `@praxis:auth webhook` | `httpAction` calls `verifyWebhookSecret` or `verifyStandardWebhook` before anything else |
| operator-only | `@praxis:auth operator` | an internal function run with `npx convex run`, or an `httpAction` comparing a bearer to an operator secret; dry run by default |
| anonymous public | `@praxis:auth public <reason>` | none, but rate-limited per hashed IP and per target, and writes go through one internal mutation |

Two identities: the public function resolves the caller with `requireUser(ctx)`; privileged work runs in an `internal*` function. Never trust a user id from `args`.

### 3.4 Data contract (mirrors 1.3)

- `schema.ts` is the contract; every table has explicit indexes for every query path (no unindexed `.filter` scans in handlers; lint-enforced).
- A change that alters a table's shape carries a note in `convex/CHANGES.md` (what, why, how to roll back) and, for a breaking change, a migration function in `<feature>/internal.ts`. `praxiflow add migration` writes both.
- Authorization lives in one place per feature: `handler.ts` helpers that every public function calls. A foundation test asserts every table has owner, stranger and unauthenticated tests (the mirror of "RLS on every table").
- File storage: upload URLs come only from an authenticated mutation; size and content-type allow-lists are checked in the handler.
- Operational limits as data: the same checked-in policy file, read by `_shared/config.ts`.

### 3.5 Rate limiting and idempotency (mirrors 1.5)

- **Rate limit:** a `rateLimits` table keyed by `(policyKey, subjectHash, windowStartedAt)` with an index, and `takeRateLimit` as an `internalMutation` returning `{allowed, remaining, retryAfter}`. Same SHA-256 subject hashing with a server secret, same fixed window. Because the mutation is transactional, the check-and-increment is atomic. (The official Convex rate-limiter component may replace the table if it gives the same result shape and hashing; decide at implementation and record it.)
- **Idempotency:** an `idempotencyKeys` table keyed by `(scope, key)` with the fingerprint, stored result and expiry; same key regex, same replay and 409-equivalent conflict (`ConvexError` with code `idempotency_conflict`). A cron deletes expired rows.
- Tests assert: clients cannot call `takeRateLimit` or read either table; the limiter allows exactly `limit` per window; a replay returns the first result.

### 3.6 Tests (mirrors 1.6)

- `convex-test` + Vitest for every public function: success, unauthenticated refused, other user refused, validation failure.
- `tests/foundation.test.ts`: every table has the three auth tests; every public function has an `@praxis:auth` marker and `args`/`returns` validators; internal tables are unreachable.
- Handler tests stub `fetch` for provider calls, as in 1.6.

### 3.7 Environments, secrets and deploys (mirrors 1.7)

- Same `.env.example` rules. Convex deployment env vars are set with `npx convex env set` per deployment.
- Secret preflight compares `process.env.X` names used in `convex/` (excluding tests) with `npx convex env list` names. Names only.
- Deploy order: env vars → `npx convex deploy` (pushes schema and functions together; schema validation is part of the push). CI deploys on `main` with a deploy key secret.
- `deploy-check` dry-runs the same sequence and states that nothing was changed.
- `docs/operations/manual-setup.md` lists what code cannot set: auth provider configuration, webhook URLs at providers, the CI deploy key.

### 3.8 Local stack and command surface (mirrors 1.8)

Same root scripts: `dev` (local Convex backend + frontend when present), `test`, `lint` (ESLint with the architecture rules, type check), `types` (`npx convex codegen`; CI fails when stale), `verify`, `deploy:check`, `deploy`.

### 3.9 Generators (mirrors 1.9)

| Command | Writes |
|---|---|
| `add resource <name> --fields …` | the table and indexes in `schema.ts`, `<name>/{queries,mutations,internal,handler}.ts`, `handler.test.ts` (owner CRUD, stranger refused, unauthenticated refused), the architecture record entry |
| `add function <feature> <name> --auth user\|webhook\|public\|operator [--kind query\|mutation\|action\|http]` | the function with marker, validators and auth helper, its handler function, a test, env names in `.env.example` |
| `add internal <feature> <name>` | an internal function and a test that clients cannot reach it (mirrors `add rpc`) |
| `add migration <name>` | a `CHANGES.md` entry and a migration function stub |

`add job` writes an internal function and its `crons.ts` entry (requires `scheduled-jobs`).

### 3.10 `verify` on Convex (mirrors 1.10)

1. Static: format, ESLint with the architecture rules (`ctx.db` only in `handler.ts`; every public function has validators, an auth marker and an auth helper call; actions never touch `ctx.db`; no cross-feature imports except through `handler.ts` exports; no unindexed scans), type check, codegen not stale, `doctor`.
2. Tests: Vitest with `convex-test`.
3. Runtime (unless `--fast`): start the local backend, push, call `/health`, run the rate-limit and idempotency probes, tear down.

## 4. Acceptance for phase 4 (adds to the parent spec)

- A fresh `serverless.supabase` project passes `verify` (full) against the local stack; its foundation pgTAP suite proves RLS on every table, the locked rate limiter and idempotency store, and that no function with `verify_jwt = false` lacks a verifier.
- `add resource` then `add function --auth webhook` then `verify` passes with no edits.
- A deliberately unsafe change (a table without RLS; a `verify_jwt = false` function without a verifier; the service-role key referenced in frontend code) fails `verify` with the rule, file, line and fix.
- A fresh `serverless.convex` project passes `verify`; `add resource` then `verify` passes; `ctx.db` in `actions.ts` and a public function without an auth helper each fail with the rule and fix.
- Both projects' CI passes on a first push, with actions pinned by SHA and the platform CLI pinned.
