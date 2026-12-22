# Architecture — shop

The platform dictates this layout. Praxis keeps the same conventions as its server stacks (contracts, typed config, tests, environments, CI, agent files and enforcement) but not the same folders, because the platform decides where functions, schema and migrations live.

This project's backend is Convex. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

```text
convex/
├── schema.ts           tables, indexes, validators (the data contract)
├── _shared/            config, http, auth, errors, observability, rateLimit, idempotency
├── <feature>/          queries.ts, mutations.ts, actions.ts, internal.ts → handler.ts, handler.test.ts
├── http.ts             HTTP actions: /health, webhooks
├── crons.ts            scheduled work
├── auth.config.ts      auth provider
└── _generated/         Convex-owned
tests/foundation.test.ts
scripts/                verify-secrets.sh, deploy-check.sh
```

## The platform model

1. The mutation is authoritative. Derived rows (notifications, feed items, audit events) are written by the same mutation, in one transaction.
2. Actions and HTTP actions are adapters: they change state only through internal mutations.
3. Delivery is a row, then ctx.scheduler.runAfter, then an internal action, then a status httpAction that updates the row by provider id.
4. Reactive queries are the freshness channel, not a source of truth.
5. A retry meets a unique index check, an idempotency key or a guarded internal mutation, never a second row.

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `generated` | `convex/_generated/**` | nothing outside itself |
| `shared` | `convex/_shared/**` | generated |
| `schema` | `convex/schema.ts` | shared |
| `config` | `convex/auth.config.ts`, `convex/convex.config.ts` | nothing outside itself |
| `http` | `convex/http.ts` | generated, shared, modules through public entries (handler.ts) |
| `crons` | `convex/crons.ts` | generated |
| `modules` | `convex/*/**/*` | generated, shared, schema, other features through their public entry (handler.ts) |
| `tests` | `tests/**`, `convex/test.setup.ts` | anything |

### Layer `generated`

Convex-owned generated code (api, server, dataModel). Never edited by hand.

- Paths: `convex/_generated/**`
- May import: nothing outside itself
- Imported by: shared, http, crons, modules, tests

Belongs here:

- Output of npx convex codegen.

Does not belong here:

- Hand edits.

### Layer `shared`

Code every feature may import: typed config, the error envelope, auth helpers, logging, the rate limiter and idempotency. Nothing here imports a feature.

- Paths: `convex/_shared/**`
- May import: generated
- Imported by: schema, http, modules, tests

Belongs here:

- config.ts, http.ts, auth.ts, errors.ts, observability.ts, rateLimit.ts, idempotency.ts.

Does not belong here:

- Feature logic.
- Imports from a feature folder.

### Layer `schema`

Tables, indexes and validators: the data contract.

- Paths: `convex/schema.ts`
- May import: shared
- Imported by: modules, tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:number"]`

Belongs here:

- Every table with an index for every query path.

Does not belong here:

- Logic.

### Layer `config`

Platform configuration: the auth provider and app configuration.

- Paths: `convex/auth.config.ts`, `convex/convex.config.ts`
- May import: nothing outside itself
- Imported by: tests

Belongs here:

- auth.config.ts and convex.config.ts.

Does not belong here:

- Logic.

### Layer `http`

HTTP actions: /health and webhooks. Each route verifies its caller before anything else.

- Paths: `convex/http.ts`
- May import: generated, shared, modules through public entries (handler.ts)
- Imported by: tests
- Generators: `npx praxiflow@2.0.0 add function <feature> <name> --auth user|webhook|public|operator [--kind query|mutation|action|http]`

Belongs here:

- http.route(...) registrations, each with an @praxis:auth marker.

Does not belong here:

- Data access: call an internal mutation.

### Layer `crons`

Scheduled work (the mirror of pg_cron).

- Paths: `convex/crons.ts`
- May import: generated
- Imported by: tests
- Generators: `npx praxiflow@2.0.0 add job <feature> <name> --schedule "0 3 * * *"`

Belongs here:

- cron registrations that call internal functions.

Does not belong here:

- Logic: schedule an internal function instead.

### Layer `modules`

Feature folders: queries, mutations and actions (transport), internal functions (the service-role surface), handler.ts (the only data access) and tests.

- Paths: `convex/*/**/*`
- May import: generated, shared, schema, other features through their public entry (handler.ts)
- Imported by: http (public entry only), tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:number"]`, `npx praxiflow@2.0.0 add function <feature> <name> --auth user|webhook|public|operator [--kind query|mutation|action|http]`, `npx praxiflow@2.0.0 add internal <feature> <name>`, `npx praxiflow@2.0.0 add job <feature> <name> --schedule "0 3 * * *"`, `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- queries.ts, mutations.ts, actions.ts, internal.ts → handler.ts, and handler.test.ts.

Does not belong here:

- ctx.db outside handler.ts.
- Importing another feature's files other than its handler.ts.
- Public functions without validators, an @praxis:auth marker and an auth helper call.

### Layer `tests`

Foundation tests (the mirror of the pgTAP foundation suite) and convex/test.setup.ts, the module list convex-test loads.

- Paths: `tests/**`, `convex/test.setup.ts`
- May import: anything
- Imported by: nothing

Belongs here:

- foundation.test.ts.

Does not belong here:

- Feature tests (they live beside the feature).

## Dependency rules

1. Each feature lives in `convex/<feature>/` and has its own `handler.ts`.
2. Another feature is imported only through `handler.ts`; never its `queries.ts`, `mutations.ts`, `actions.ts` or `internal.ts`.
3. Call order inside a feature: `queries.ts` / `mutations.ts` / `actions.ts` / `internal.ts` → `handler.ts`. A file imports only the next stage, never an earlier one and never one further down.
4. Data access (`ctx.db`) happens only in `handler.ts`.
5. Every feature has a test (`**/*.test.ts`).
6. Only `convex/_shared/config.ts`, `convex/auth.config.ts` and `convex/convex.config.ts` read the environment; everything else receives config.
7. `generated`, `shared`, `schema`, `config` and `crons` never import from `modules`.

## Stack conventions

- Every public function, action and HTTP route carries a `// @praxis:auth <mode>` comment directly above it (user, webhook, operator, or public with a reason).
- Public functions validate args and returns, call the auth helper first (requireUser(ctx)), and never trust a user id from args.
- Derived rows are written by the same mutation; actions change state only through internal mutations.
- Every table has an index for every query path; no unindexed .filter scans.

## Contracts

| Contract | Path |
| --- | --- |
| schema | `convex/schema.ts` |
| api | `convex/_generated/api.d.ts` |
| changes | `convex/CHANGES.md` |

## Anchors

| File | Anchors |
| --- | --- |
| `convex/schema.ts` | `@praxis:tables` |
| `convex/http.ts` | `@praxis:routes` |
| `convex/crons.ts` | `@praxis:crons` |
| `convex/convex.config.ts` | `@praxis:env` |

## Capabilities

- `scheduled-jobs`

## Enforcement

- eslint (@convex-dev/eslint-plugin 6.0.1) checks the layer rules; config: `eslint.architecture.mjs`, written from `praxis.architecture.json`. Run `pnpm run lint`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, public functions without an @praxis:auth marker, the helper it names or args and returns validators, and the database (ctx.db) outside handler.ts, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
