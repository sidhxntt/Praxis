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
