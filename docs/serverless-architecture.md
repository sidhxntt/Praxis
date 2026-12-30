# Serverless architecture

Praxis offers two serverless platforms: Convex (`serverless.convex`) and
Supabase (`serverless.supabase`). Both follow the same conventions as the
server stacks (contracts, typed config, one error envelope, tests, environments,
CI, agent files, enforcement) but not the same folders, because each platform
dictates its own layout. Convex mirrors the Supabase template one-to-one,
keeping each rule and changing only the mechanism.

## Before you start and limits

- You need Node.js 24; for Supabase also Docker (the local stack, `verify` and
  type generation run on it). The Supabase CLI and Deno are pinned dev
  dependencies.
- Capabilities are chosen when the project is created. `praxiflow add` cannot
  add one to a serverless project: on a full-stack project it adds
  `deployment.vercel`, `deployment.netlify` or a landing-page template, and on
  a backend-only one nothing.
- There is no Kubernetes, Terraform, Docker Compose, Railway or Render output,
  and no Docker image of the frontend.
- Praxis writes the architecture, not your product. Its rules run in lint,
  tests, `verify` and CI; they report mistakes and block no edit or command.

## What is left for you

Follow the project's `docs/operations/manual-setup.md`. In outline:

- Create the Convex or Supabase project (and the Clerk application, if chosen)
  in your own accounts. Praxis creates no accounts and deploys nothing.
- Set the environment variables named in `.env.example` on each deployment.
- Add the CI secrets. Convex: `CONVEX_DEPLOY_KEY` (without it the deploy is
  skipped with a notice); a full-stack project also reads the repository
  variables `CONVEX_URL` and `CLERK_PUBLISHABLE_KEY`. Supabase:
  `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF` and
  `SUPABASE_FUNCTION_SECRETS`; until all four exist, the deploy job on `main`
  fails and names the missing ones.
- A repository owned by a GitHub organisation also needs a `GITLEAKS_LICENSE`
  secret passed to the Gitleaks step ([gitleaks-action](https://github.com/gitleaks/gitleaks-action)).

## Convex directory map

```text
convex/
  schema.ts            tables and indexes: the data contract
  convex.config.ts     declared environment variables (validated at deploy)
  _shared/             config, http, auth, errors, observability, rateLimit, idempotency
  <feature>/
    queries.ts         public reads (transport)
    mutations.ts       public writes (transport)
    actions.ts         provider calls (transport; never ctx.db)
    internal.ts        internal functions: the privileged surface
    handler.ts         logic and authorization: the only ctx.db use
    handler.test.ts    convex-test + Vitest
  http.ts              /health and webhooks
  crons.ts             scheduled work
  auth.config.ts       the auth provider Convex trusts
  _generated/          Convex-owned generated code (committed)
  CHANGES.md           data contract history
tests/                 foundation suite, _shared unit tests, ESLint rule tests
eslint-rules/          the Praxis architecture rules (local ESLint plugin)
scripts/               verify, verify-secrets, deploy-check, deploy, local-backend-check
docs/operations/manual-setup.md
```

## Rules the template enforces

| Rule | Enforced by |
|---|---|
| Every public function and HTTP route carries `// @praxis:auth user\|webhook\|operator\|public <reason>` and calls the mode's helper first | ESLint `praxis/function-contract`, `tests/foundation.test.ts` |
| Every registered function declares `args` and `returns` validators | ESLint `praxis/function-contract` and `@convex-dev/require-args-validator`, foundation suite |
| `ctx.db` only in `<feature>/handler.ts` (and the two foundation stores) | ESLint `praxis/no-db-outside-handler` |
| Actions and HTTP actions never use `ctx.db` | ESLint `praxis/no-db-in-actions` |
| Features import each other only through `handler.ts`; `_shared/` imports no feature | ESLint `praxis/no-cross-feature-imports` |
| No unindexed scans or unbounded reads | `@convex-dev/no-filter-in-query`, `@convex-dev/no-collect-in-query` |
| Only `_shared/config.ts` reads the environment | `@convex-dev/no-process-env` (auth.config.ts excepted) |
| Every table is private or has success, unauthenticated and another-user tests | foundation suite |
| Rate limiting and idempotency are database-enforced and unreachable from clients | foundation suite |
| Generated code is current | `verify` (`static.convex-codegen` offline, `runtime.convex` against what Convex writes); CI: push to a local backend, `git diff --exit-code convex/_generated` |
| The marker matches the code; the database only in `handler.ts`; validators on every public function | `praxiflow doctor --architecture` (`convex-auth-marker`, `convex-db-outside-handler`, `convex-validators`), without the project's dependencies. The marker and the validators are a note for functions from before the project [adopted Praxis](agent-foundation.md) |

`convex/_generated/api.d.ts` and the `Env` type of `server.d.ts` depend only
on the function modules and the variables `convex/convex.config.ts` declares.
Praxis renders them the way `npx convex codegen` does (byte for byte, checked
against a real push), so composing capabilities and running a generator keep
the project type-checking without a deployment.

Errors reach clients as `ConvexError` data with the server stacks' envelope
(`status`, `code`, `message`, `details`, `requestId`); HTTP routes return the
same object under `"error"`.

## Environments and deploys

Each deployment holds its own variables; `.env.example` documents every name,
and `.env.development.local` / `.env.production.local` (gitignored) hold the
values pushed with `npx convex env set --from-file`. The deploy order is fixed:
variables first (checked by name with `scripts/verify-secrets.sh`), then
`npx convex deploy`. CI deploys on `main` with a `CONVEX_DEPLOY_KEY` secret and
skips the deploy with a notice until the key exists.

## Generators

| Command | Writes |
| --- | --- |
| `add resource <name> [--fields …]` | the table and its indexes in `schema.ts`; `<name>/{queries,mutations,internal,handler}.ts`; `handler.test.ts` (owner CRUD, stranger and unauthenticated refused, validation, idempotent create); a rate-limit policy; a `CHANGES.md` entry; the record's features |
| `add function <feature> <name> --auth user\|webhook\|public\|operator [--kind query\|mutation\|action\|http]` | `user`: a query, mutation (default) or action with its marker, validators and `requireUser` first; `webhook`, `public`, `operator`: an HTTP route in `http.ts` that verifies its caller first (a secret declared in `convex.config.ts` and `.env.example`, a rate limit per hashed IP, or the operator secret). Its handler function and its test either way |
| `add internal <feature> <name>` | an internal mutation and a test that it runs for the server and no client can call it |
| `add migration <name>` | a `CHANGES.md` entry and a dry-run-by-default migration function in `convex/migrations/` |
| `add job <feature> <name> [--schedule "<cron>"]` | an internal mutation; with `--schedule` (scheduled-jobs) its `crons.ts` entry (minute 0 is refused, as ESLint refuses it), without (background-jobs) an `enqueue<Name>` helper on the scheduler |

Each rewrites `convex/_generated` as codegen would. `add endpoint` is
Express's; on Convex it points at `add function`. MCP: `add_resource`,
`add_function`, `add_internal`, `add_job`, `add_migration`.

## verify on Convex

1. Static: ESLint with the architecture rules, the type check,
   `doctor --architecture`, `doctor`, and `static.convex-codegen`.
2. Tests: Vitest with convex-test (feature tests and the foundation suite).
   In a full-stack project the frontend's lint, type check and tests are
   steps of their own, and verify runs `lint:convex` and `test:convex`
   instead of the root scripts that run both sides.
3. Runtime (unless `--fast`, `runtime.convex`): a copy of the project (its
   `node_modules` linked; the checkout's own `.env.local` and `.convex/` are
   never touched) is pushed to an anonymous local backend with throwaway
   values for the required variables; the code Convex generates is compared
   with the committed `convex/_generated`; `/health` is called; the limiter
   must allow exactly two calls of a limit-two policy; the example webhook
   must replay a redelivered event and answer 409 to a changed one. Then the
   backend is stopped and the copy removed.

## Capabilities on Convex

Every capability spec 6.4 applies on Convex is implemented in its
`pro.capability.*` folder (entries selected by `platform: "convex"`), and has
a spec in `cli/scripts/runtime/capabilities/platforms/convex/` that passes
against a local backend:

| Capability | On Convex |
| --- | --- |
| fine-grained-auth | `convex/_shared/permissions.ts`: a role table and `requirePermission(ctx, "<permission>")`, an auth helper ESLint accepts first; roles come from the token's `roles`/`role` claim; `convex/access/` |
| social-auth | the auth provider's setting: `docs/operations/social-sign-in.md` and a manual-setup step (Clerk includes it, so `--auth clerk` refuses the option) |
| background-jobs | `convex/jobs/`: the row records the intent, `ctx.scheduler.runAfter` runs it after the mutation commits, the job updates the same row; finished rows are swept daily |
| scheduled-jobs | `crons.ts` entries calling internal functions, `convex/schedule/` records each run (`lastRun`), with a one-minute heartbeat |
| email-tasks | `convex/email/`: a queued row, an internal action calling an HTTP email API (`EMAIL_*`, off unless `EMAIL_ENABLED=true`), the provider's id recorded on the row |
| object-storage | `convex/files/`: upload URLs from an authenticated mutation, size and type allow-list (`limits.json`), owner-only download URLs, an hourly sweep of refused and abandoned uploads |
| search | a `search_title` search index on `notes`, filtered by owner; `convex/search/` |
| realtime | built in: reactive queries (`docs/operations/realtime.md`); the spec watches a query receive a change |
| feature-flags | `FEATURE_FLAGS` in the format every stack shares; `convex/_shared/flags.ts`, `convex/flags/` |
| seed-data | `npm run seed` (`seed/internal:run`), idempotent, refused unless `SEED_DATA_ENABLED=true` |
| sentry | `convex/_shared/sentry.ts`: Sentry envelopes over fetch from actions and HTTP actions (`captureErrors`), `monitoring/internal:sentryCheck` |
| load-testing | `load-tests/smoke.js` for k6 (`npm run load:test`, the image `grafana/k6:1.3.0` in Docker); `BASE_URL` defaults to `http://host.docker.internal:3211`, the local backend on the host; the spec runs this script |
| synthetic-monitoring | `scripts/synthetic-check.mjs` and a scheduled workflow against `CONVEX_SITE_URL` |

The rest are refused with a reason (`praxiflow options`,
`constraints.serverlessRefusals`): the platform manages them.

## Frontend connectors

In a full-stack project the frontend gets the Convex client and an env check
that fails with the variable's name: `ConvexProvider` for Next.js and Vite
React, and the official framework-agnostic `convex/browser` client for Vue
(a live-query composable), Astro (HTTP client for frontmatter, WebSocket
client for scripts) and Angular (a service exposing live queries as signals).
The provider wraps the app: `app/layout.*` (Next.js) and `src/main.*` (Vite)
render `<ConvexClientProvider>`. The frontend CI build reads the repository
variables `CONVEX_URL` and `CLERK_PUBLISHABLE_KEY` (local placeholders until
they are set).

With `--auth clerk`, `ConvexClientProvider` is `ClerkProvider` plus
`ConvexProviderWithClerk` (`@clerk/nextjs` or `@clerk/react`), so every
Convex call carries Clerk's `convex` JWT template; the backend trusts Clerk's
issuer through `AUTH_ISSUER_URL`. Clerk on Convex is offered for Next.js and
Vite; Vue, Astro and Angular are refused with the reason (no React provider)
and keep `--auth platform`, which accepts any OIDC issuer, Clerk's included.

## Generating a serverless project

```bash
npx praxiflow notes --type backend --architecture serverless --platform supabase
npx praxiflow notes --type fullstack --architecture serverless --platform convex --framework vite
```

Both platforms pair with each of the five frontends (Next.js, Vite React, Vue,
Astro, Angular). The resolver composes `serverless.<platform>`, then
`foundation.core`, with the frontend modules before them and the frontend's
deploy targets after (`deployment.vercel`, `deployment.netlify`).

The platform folder (`convex/` or `supabase/`) sits at the repository root in
both shapes; a full-stack project adds `frontend/` beside it as an npm, pnpm,
Yarn or Bun workspace. There is no `backend/` folder and no Compose file: the
platform's own local stack (`npx convex dev`, `supabase start`) replaces it.
The serverless template writes the full-stack root itself (`package.json`
with the `frontend` workspace, `README.md`, `.gitignore`,
`pnpm-workspace.yaml`); `base.workspace` serves the server stacks only.

### Root commands

| Script | Backend-only | Full-stack |
|---|---|---|
| `dev` | the platform's local stack | the platform's (`dev:convex` / `dev:supabase`) and the frontend's (`dev:frontend`) side by side |
| `test` | Vitest with convex-test / Deno tests then pgTAP | `test:frontend`, then `test:convex` / `test:supabase` |
| `lint` | ESLint with the architecture rules and the type check / `deno fmt`, `deno lint`, `supabase db lint` | `lint:frontend`, then `lint:convex` / `lint:supabase` |
| `build` | none | the frontend's build |
| `types` | `convex codegen` / `supabase gen types` | the same |
| `verify` | the platform's own checks | `npx praxiflow@<version> verify` (`verify:convex` / `verify:supabase` run the platform's) |
| `deploy:check`, `deploy` | the platform's dry run and ordered deploy | the same |

### CI

A backend-only project has one workflow (`ci.yml`). A full-stack project has
two: `.github/workflows/ci.yml` for the frontend (install, `lint:frontend`,
`test:frontend`, `build`; it replaces the frontend module's own and runs only
when `frontend/`, the root `package.json` or the lockfile change) and the
backend's (`convex.yml` or `supabase.yml`, the backend-only workflow with the
platform's scripts), which runs `praxiflow doctor` and the deploy on `main`.

### The architecture record

`foundation.core` writes `praxis.architecture.json` with `architecture:
"serverless"`, the platform, `root: ""` and `frontend: "frontend"` (or `null`),
the features (Convex feature folders, Supabase function folders), and from it
`AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes
(`convex/README.md`, `convex/_shared/README.md`;
`supabase/migrations/README.md`, `supabase/functions/README.md`,
`supabase/functions/_shared/README.md`), `docs/decisions/0001-architecture.md`
and, on Convex, `eslint.architecture.mjs`, which `eslint.config.mjs` imports.
Supabase is enforced by `doctor --architecture`, `supabase db lint`, pgTAP
and the Deno checks; its `deno fmt` leaves the Markdown folder notes alone.

### Not available yet, and refused combinations

Not available yet in this build: a Docker image of the frontend
(`--deploy docker`) beside either platform, because the frontend imports the
platform's generated code from the repository root, outside the frontend
image. It stops generation with exit code 2, the `--json` error code
`not_available` and the reason (`praxiflow options` lists it under
`constraints.notAvailableYet`); deploy the frontend with Vercel or Netlify.

Refused by a compatibility rule, each with the reason and what to choose:

- Clerk with a Vue, Astro or Angular frontend, on both platforms (Next.js and
  Vite have it), and Clerk on Supabase with search, realtime, object-storage
  or fine-grained-auth (they key rows to Supabase Auth users).
- `backend.auth.social` with Clerk, as on the server stacks: Clerk includes
  social sign-in, and the flag would turn on the platform's own providers.
- Railway and Render, which host server backends.
- The capabilities the platform manages itself (`constraints.serverlessRefusals`).

Convex has Clerk, social sign-in, fine-grained permissions and every
capability that applies there (above).

## Supabase: generators, verify and capabilities

### Generators

| Command | Writes |
|---|---|
| `add resource <name> [--fields ...]` | `supabase/migrations/<timestamp>_create_<name>.sql` (owner, fields, checks, indexes, RLS, owner policies with `(select auth.uid())`, grants for `authenticated`, `updated_at` trigger; audited with compliance-audit), `supabase/tests/NN_<name>_test.sql` (owner CRUD, stranger and anon refused), `types/database.ts` regenerated |
| `add function <name> --auth <mode>` | `supabase/functions/<name>/` (`index.ts`, `handler.ts`, `handler_test.ts`, `deno.json`), its `config.toml` block at `@praxis:functions`, its secret in `.env.example`, the feature in the record and agent files |
| `add rpc <name> --role <role>` | a `security definer` function with `search_path = ''`, the revoke/grant pair, a pgTAP privilege test, the types |
| `add migration <name>` | an empty migration with the What/Why/Reversible header |
| `add job <name> --schedule <cron> [--function <fn>]` | a `pg_cron` schedule calling `public.job_<name>()` (or the function through `pg_net` and Vault), and its test (needs scheduled-jobs) |

`--auth` decides `verify_jwt` and the verifier `index.ts` wires: `user`
(`verify_jwt = true`, `callerFromJwt`), `webhook` (`verifyWebhookSecret`),
`hook` (`verifyStandardWebhook` over the raw body), `public` (`@praxis:public`,
a rate limit per hashed IP added to `operational_policy.json` and the
database's copy) and `operator` (`verifyServiceRoleBearer`, a dry run by
default). Generating the types starts a throwaway local database (Docker and the
project's pinned Supabase CLI); without them the files are kept and the
generator exits 5 with the command that finishes the job. Feature names are
snake_case, so a function is `send_email`, not `send-email`.

### Verify

`praxiflow verify` copies `supabase/` to a temporary folder, gives it its own
`project_id` (`praxis-verify-<name>`, at most 40 characters: the Supabase CLI
cuts longer ids when it names containers, so a longer one ends in a short hash
of the whole name) and a free loopback port for every port in `config.toml`,
and runs the Supabase CLI against the copy:

| Phase | Steps |
|---|---|
| static | `deno fmt --check`, `deno lint`, `deno check` (Edge Functions), the frontend's lint and type check in a full-stack project, `doctor`, `doctor --architecture` |
| tests | `deno test`; the frontend's tests in a full-stack project; `supabase start` (no Studio, logging, pooler, image proxy or edge runtime; Mailpit only with email-tasks); `supabase test db`; `supabase db lint --schema public,private`; `types/database.ts` against `supabase gen types` |
| runtime | `supabase functions serve` with throwaway secrets; every function answers below 500; `take_rate_limit` allows exactly its limit and refuses the anon key; an idempotent replay returns the first response; the capability specs' Supabase probes; `supabase stop --no-backup` |

The stack starts once; with `--fast`, or when a step failed, it is stopped at
the end of the tests phase.

### Enforcement

`doctor --architecture` fails a public table without row level security, a
`verify_jwt = false` function whose `index.ts` calls no verifier from
`_shared/auth.ts` (and has no `@praxis:public` reason), the service-role key
in frontend code, and a `types/database.ts` missing a table the migrations
create; it warns on a migration without its header. Each finding names the
rule, file, line and fix.

### An adopted project

A Supabase project that `praxiflow adopt` brought onto the architecture keeps
its migrations, access rules and function addresses as they were. Its record
has a field that says what was there on that day (`adopted` in
[`praxis.architecture.json`](agent-foundation.md)), and the checks go by it:

| What | In an adopted project |
|---|---|
| `supabase-migration-header`, `supabase-rls` | one note for all migrations up to the last old one that have no header, and one for each table they left open; an error or warning for later migrations, also when one takes row level security off an old table |
| `supabase-verify-jwt` | a note for an old function that had `verify_jwt = false`; an error for a new function, and for an old one that is opened later |
| feature names | an old function keeps its folder's name, hyphens included; new ones are snake_case |
| `supabase db lint` | issues of an old database function are left out until a later migration writes it again |
| functions served by `verify` | an old function must start; what it answers without its real variables is its own |
| rate limiter and idempotency probes | run once the project has Praxis's foundation migration, which an adoption does not add |
| `add function --auth public` | refused until then, with how to add that migration |
| `add resource` | its migration also makes the schema `private` when there is none |

The copies of `supabase/` that `adopt`, `verify` and the generators start name
neither the live project nor another local stack: `<ref>.supabase.co` becomes a
name no server has, and the project's own local address the gateway of the
copy. An old migration that schedules a job or a webhook can therefore not call
the live project from there. For every project, `api.port` and `db.port` get a
free port also when `config.toml` leaves them out, and a start in which a
container is not healthy in time, as on a busy computer, is tried once more.

### Capabilities

| Capability | On Supabase |
|---|---|
| background-jobs | Supabase Queues (`pgmq`): `enqueue_job`, `claim_jobs`, `finish_job` (service_role), the operator-only `jobs_worker` function (`jobs.ts` by name; retries, then archives) |
| scheduled-jobs | `pg_cron`, with the hourly retention job; `add job` |
| email-tasks | a `send_email` job and `_shared/email.ts`: Mailpit locally, Resend in production, live only with `EMAIL_ENABLED=true` |
| object-storage | the private `uploads` bucket (10 MiB, a content-type allow-list) with owner-folder policies |
| search | `public.documents` with a generated `tsvector`, a GIN index and `search_documents` (RLS applies) |
| realtime | `public.messages` in the `supabase_realtime` publication, replica identity full |
| feature-flags | `public.feature_flags` (read by signed-in users) and `_shared/flags.ts` (`FEATURE_FLAGS` overrides) |
| seed-data | an idempotent `seed.sql` with a local demo user |
| sentry | error log lines of every function sent to Sentry (`SENTRY_DSN`), without headers, cookies or bodies |
| synthetic-monitoring | `scripts/synthetic-check.mjs` and a 15-minute workflow against the health function |
| load-testing | `load/k6-health.js` (`npm run load:smoke`) |
| compliance-audit | append-only `private.audit_events` filled by triggers (`private.enable_audit(table)`) |
| social-auth | GitHub and Google in Supabase Auth (`config.toml`, credentials through `env(...)`) |
| fine-grained-auth | `private.user_roles`, the access token hook (`app_roles`), `has_role`, the guarded `admin_status` |

The others are platform-managed and refused with their reason. A new project's
`types/database.ts` is assembled from typegen output for the tables and
functions its capabilities create (`templates/serverless.supabase/types/fragments.json`).

### Clerk

With `--auth clerk`, `config.toml` enables `[auth.third_party.clerk]` (its
domain from `CLERK_DOMAIN`), and the Next.js and Vite Supabase clients pass the
Clerk session token as `accessToken`. Row level security reads the Clerk user
id as `auth.jwt() ->> 'sub'` (text): generated resources and RPCs use it, a
`--auth user` function is refused, and `docs/operations/manual-setup.md` lists
the Clerk and Supabase dashboard steps. Clerk is the only sign-in:
`config.toml` sets `enable_signup = false` under `[auth]` and `[auth.email]`,
and the manual setup turns off signups and every Supabase Auth provider on the
hosted project, so nobody gets an `authenticated` token from Supabase Auth
without going through Clerk.
