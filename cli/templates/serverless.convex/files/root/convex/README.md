# convex/

The backend. Convex deploys every `.ts` file here whose name has one dot;
files with more dots (`*.test.ts`, `*.config.ts`, `test.setup.ts`) are not
deployed.

## What belongs where

| Path | Holds | Rules |
|---|---|---|
| `schema.ts` | tables, indexes, validators: the data contract | every query path has an index; a shape change gets an entry in `CHANGES.md` |
| `convex.config.ts` | the declared environment variables | every name is documented in `.env.example` |
| `_shared/` | config, HTTP, auth, errors, observability, rate limit, idempotency | imports no feature (see `_shared/README.md`) |
| `<feature>/queries.ts`, `mutations.ts` | public reads and writes (transport) | `// @praxis:auth <mode>`, `args` and `returns` validators, auth helper first, no `ctx.db` |
| `<feature>/actions.ts` | provider calls (transport) | never `ctx.db`; state changes only through `internal.ts` |
| `<feature>/internal.ts` | internal functions, migration functions | unreachable from clients; trust their arguments |
| `<feature>/handler.ts` | the feature's logic and authorization | the only `ctx.db` use for the feature; other features import only this file |
| `<feature>/handler.test.ts` | convex-test + Vitest | success, unauthenticated, another user and validation failure for every public function |
| `http.ts` | HTTP routes (`/health`, webhooks) | marker on every route; a webhook verifies its caller first |
| `crons.ts` | scheduled work | calls internal functions only |
| `auth.config.ts` | the auth provider Convex trusts | values come from the environment |
| `_generated/` | Convex-owned generated code | committed; regenerate with `npm run types` or `npx convex dev` |

ESLint (`eslint.config.mjs`, `eslint-rules/praxis-convex.mjs`) and
`tests/foundation.test.ts` enforce these rules.

## Adding a feature

Use the generators instead of copying files by hand:

- `praxiflow add resource <name> --fields …`: table, indexes, the five feature files and tests
- `praxiflow add function <feature> <name> --auth user|webhook|public|operator`
- `praxiflow add internal <feature> <name>`
- `praxiflow add migration <name>`: a `CHANGES.md` entry and a migration function

Auth modes: `user` (signed-in caller, `requireUser(ctx)` first), `webhook`
(`verifyWebhookSecret` / `verifyStandardWebhook` first), `operator`
(`requireOperator`, or an internal function run with `npx convex run`) and
`public <reason>` (no caller identity; rate-limit it).

The Convex documentation for the installed version ships in
`node_modules/convex/docs/` (start with `what-to-use-when.md`).
