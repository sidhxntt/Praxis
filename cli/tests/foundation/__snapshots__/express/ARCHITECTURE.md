# Architecture — shop

This project's backend is TypeScript + Express, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

```text
src/
├── server.ts           composition root
├── app.ts              createApp(deps); tests import it with START_SERVER=false
├── config/index.ts     loadConfig(): typed, validated
├── platform/           adapters: lifecycle, logger, database, locks, idempotency, …
├── http/               middleware, errors, health, router (mounts modules)
├── modules/<feature>/  index.ts, routes.ts, service.ts, repository.ts, schemas.ts, errors.ts, jobs.ts, tests
└── jobs/               worker.ts, scheduler.ts
prisma/                 schema.prisma, migrations/, seed.ts
openapi/openapi.yaml    the API contract
test/                   integration and contract tests
```

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `src/server.ts`, `src/app.ts`, `src/http/router.ts` | anything |
| `config` | `src/config/**` | nothing outside itself |
| `platform` | `src/platform/**` | config |
| `http` | `src/http/**` | config, platform |
| `modules` | `src/modules/*/**` | config, platform, http, other features through their public entry (index.ts) |
| `jobs` | `src/jobs/**` | config, platform, modules through public entries (index.ts) |
| `db` | `prisma/**` | config, platform |
| `tests` | `test/**` | anything |

### Layer `root`

Composition root: loads config, starts platform adapters in order, builds the app, mounts module routers and registers shutdown. The only place modules are wired together.

- Paths: `src/server.ts`, `src/app.ts`, `src/http/router.ts`
- May import: anything
- Imported by: tests

Belongs here:

- Wiring: the order adapters start in, middleware order, which routers are mounted where.

Does not belong here:

- Business logic (it belongs in a module's service).

### Layer `config`

Reads and validates the environment once, at startup, into a typed object (zod). Fails fast with the key name; production refuses unsafe defaults.

- Paths: `src/config/**`
- May import: nothing outside itself
- Imported by: root, platform, http, modules, jobs, db, tests

Belongs here:

- The typed config object and its validation.
- Production guards (signing key length, CORS, debug).

Does not belong here:

- Reading process.env anywhere else: pass config values in instead.
- Imports from any other layer.

### Layer `platform`

Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency). Each has start() and stop() and registers with the lifecycle. No business logic.

- Paths: `src/platform/**`
- May import: config
- Imported by: root, http, modules, jobs, db, tests

Belongs here:

- One adapter per external system, with start() and stop().
- The lifecycle registry (start in order, stop in reverse).

Does not belong here:

- Business rules or feature types.
- Imports from modules, http or jobs.

### Layer `http`

Middleware stack, error mapping to the error envelope, and the health endpoints. No business logic.

- Paths: `src/http/**`
- May import: config, platform
- Imported by: root, modules, tests

Belongs here:

- Middleware (request id, access log, security headers, CORS, limits, rate limit, idempotency, auth).
- The AppError hierarchy and the error handler.
- /api/v1/health/{live,ready,startup}.

Does not belong here:

- Feature routes (they belong in src/modules/<feature>/routes.ts).
- Imports from modules: router.ts, the one file that mounts them, belongs to the composition root.

### Layer `modules`

Feature slices. Each owns its routes, service, repository, schemas, errors, jobs and tests, and exposes a public entry (index.ts).

- Paths: `src/modules/*/**`
- May import: config, platform, http, other features through their public entry (index.ts)
- Imported by: root, jobs (public entry only), tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`, `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]`

Belongs here:

- One folder per feature: routes.ts → service.ts → repository.ts, plus schemas.ts, errors.ts, jobs.ts and tests.
- index.ts: the only file other modules may import.

Does not belong here:

- Importing another module's files other than its index.ts.
- Database access outside repository.ts.
- Reading process.env.

### Layer `jobs`

Worker and scheduler entry points that run tasks the modules define.

- Paths: `src/jobs/**`
- May import: config, platform, modules through public entries (index.ts)
- Imported by: root, tests

Belongs here:

- worker.ts and scheduler.ts entry points.

Does not belong here:

- Task logic (it belongs in the owning module's jobs.ts).

### Layer `db`

The Prisma schema, migrations and seed script.

- Paths: `prisma/**`
- May import: config, platform
- Imported by: root, tests
- Generators: `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- schema.prisma, migrations/ and seed.ts.

Does not belong here:

- Editing a migration that may have been applied: add a new one.

### Layer `tests`

Integration and contract tests (real database in CI).

- Paths: `test/**`
- May import: anything
- Imported by: root

Belongs here:

- Integration, contract and health tests.

Does not belong here:

- Unit tests of one module (they live beside the module).

## Dependency rules

1. Each feature lives in `src/modules/<feature>/` and has its own `index.ts`.
2. Another feature is imported only through `index.ts`; never its `repository.ts`, `schemas.ts` or `errors.ts`.
3. Call order inside a feature: `routes.ts` → `service.ts` → `repository.ts`. A file imports only the next stage, never an earlier one and never one further down.
4. Data access (`src/platform/database.ts`, `src/generated/**` and `@prisma/client`) happens only in `repository.ts`.
5. Every feature has a test (`**/*.test.ts`).
6. Only `src/config/**`, `src/server.ts` and `src/jobs/worker.ts` read the environment; everything else receives config.
7. `config`, `platform`, `http` and `db` never import from `modules`.
8. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).

## Stack conventions

- Routes are transport only: parse, validate with the module's zod schemas, call the service, map the result.
- Register adapters with the lifecycle in src/platform/lifecycle.ts; never connect a client at import time.
- Tests import the app with START_SERVER=false and need no running services for unit tests.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| database | `prisma/schema.prisma` |
| migrations | `prisma/migrations` |

## Anchors

| File | Anchors |
| --- | --- |
| `src/server.ts` | `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:middleware`, `@praxis:shutdown`, `@praxis:startup` |
| `src/config/index.ts` | `@praxis:config-shape`, `@praxis:config`, `@praxis:config-values` |
| `src/http/router.ts` | `@praxis:imports`, `@praxis:routes` |
| `prisma/schema.prisma` | `@praxis:models` |
| `openapi/openapi.yaml` | `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components` |
| `test/support/env.ts` | `@praxis:config` |
| `src/jobs/worker.ts` | `@praxis:imports`, `@praxis:platform`, `@praxis:jobs` |

## Capabilities

- `redis-cache`
- `background-jobs`
- `sentry`

## Enforcement

- dependency-cruiser 18.9.1 checks the layer rules; config: `.dependency-cruiser.cjs`, written from `praxis.architecture.json`. Run `npm run lint:architecture`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
