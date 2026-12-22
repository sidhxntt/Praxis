# Serverless architecture

Praxis 2.0 offers two serverless platforms: Convex (`serverless.convex`) and
Supabase (`serverless.supabase`). Both follow the same conventions as the
server stacks (contracts, typed config, one error envelope, tests, environments,
CI, agent files, enforcement) but not the same folders, because each platform
dictates its own layout. The full contract is
`docs/superpowers/specs/2026-12-21-serverless-reference-patterns.md`; Convex
mirrors the Supabase template one-to-one, keeping each rule and changing only
the mechanism.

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
| Generated code is current | CI: push to a local backend, `git diff --exit-code convex/_generated` |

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

## Frontend connectors

In a full-stack project the frontend gets the Convex client and an env check
that fails with the variable's name: `ConvexProvider` for Next.js and Vite
React, and the official framework-agnostic `convex/browser` client for Vue
(a live-query composable), Astro (HTTP client for frontmatter, WebSocket
client for scripts) and Angular (a service exposing live queries as signals).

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
`pnpm-workspace.yaml`); `base.workspace` serves Express only.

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

### Not available yet

These stop generation with exit code 2 and a reason (`praxiflow options` lists
them under `constraints.notAvailableYet`):

- Clerk (`--auth clerk`) beside Convex or Supabase: the Clerk session has to be
  wired into each frontend's platform client. Both backends already trust an
  OIDC issuer, so a later switch needs no migration.
- Social sign-in and fine-grained permissions (`--auth-options`).
- The capabilities that apply on a platform (spec 6.4): background and
  scheduled jobs, email, object storage, search, realtime, feature flags, seed
  data, Sentry, load testing and synthetic monitoring. The ones that do not
  apply are refused with their own reason.
- A Docker image of the frontend (`--deploy docker`). Railway and Render host
  server backends and are refused next to a serverless one.
