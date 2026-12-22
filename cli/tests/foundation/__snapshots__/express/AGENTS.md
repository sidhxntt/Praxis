# AGENTS.md — shop

Instructions for coding agents (and people) working in this repository. Praxis 2.0.0 wrote this file from `praxis.architecture.json`, the machine-readable architecture record. `npx praxiflow@2.0.0 sync` rewrites it when the record changes and leaves it alone once you edit it by hand (`npx praxiflow@2.0.0 sync --force` rewrites it anyway). `ARCHITECTURE.md` explains the layout.

## Before you finish

- Run `npx praxiflow@2.0.0 verify` and fix every finding; each one names the rule, the file, the line and the fix.
- Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.
- Unsure where a file goes or what it may import? Run `npx praxiflow@2.0.0 explain <path>` (add `--json` for a machine-readable answer).
- `npx praxiflow@2.0.0 status` shows drift, stale agent files and the command to run next.

## Stack

- Backend: TypeScript + Express (server architecture)
- Capabilities: `redis-cache`, `background-jobs`, `sentry`
- Features: `orders`, `users`
- Node package manager: npm for every Node command; do not add another package manager's lockfile.

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server (or the local platform stack) with reload |
| `npm run test` | Run the tests |
| `npm run lint` | Lint |
| `npm run typecheck` | Type check |
| `npm run lint:architecture` | Check the layer rules (fails on a forbidden import) |
| `npm run migrate` | Apply committed migrations |
| `npm run worker` | Run the background-job worker (after a build) |
| `npx praxiflow@2.0.0 verify` | Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish |

## Generators

| Command | Writes |
| --- | --- |
| `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]` | a feature module (routes, service, repository, schemas, errors and a test), the model and a migration, the OpenAPI paths and schemas, the route registration at the routes anchor, and the record's features |
| `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>` | a handler, a service function, a request/response schema, the OpenAPI entry and a test in an existing module |
| `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]` | a task in the module's jobs file, its worker registration and a test |
| `npx praxiflow@2.0.0 add migration <name>` | an empty migration in the stack's migration tool |

## Layers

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

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `src/modules/<feature>/` and has its own `index.ts`.
- Another feature is imported only through `index.ts`; never its `repository.ts`, `schemas.ts` or `errors.ts`.
- Call order inside a feature: `routes.ts` → `service.ts` → `repository.ts`. A file imports only the next stage, never an earlier one and never one further down.
- Data access (`src/platform/database.ts`, `src/generated/**` and `@prisma/client`) happens only in `repository.ts`.
- Every feature has a test (`**/*.test.ts`).
- Only `src/config/**`, `src/server.ts` and `src/jobs/worker.ts` read the environment; everything else receives config.
- `config`, `platform`, `http` and `db` never import from `modules`.
- Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).
- Routes are transport only: parse, validate with the module's zod schemas, call the service, map the result.
- Register adapters with the lifecycle in src/platform/lifecycle.ts; never connect a client at import time.
- Tests import the app with START_SERVER=false and need no running services for unit tests.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| database | `prisma/schema.prisma` |
| migrations | `prisma/migrations` |

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

| File | Anchors |
| --- | --- |
| `src/server.ts` | `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:middleware`, `@praxis:shutdown`, `@praxis:startup` |
| `src/config/index.ts` | `@praxis:config-shape`, `@praxis:config`, `@praxis:config-values` |
| `src/http/router.ts` | `@praxis:imports`, `@praxis:routes` |
| `prisma/schema.prisma` | `@praxis:models` |
| `openapi/openapi.yaml` | `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components` |
| `test/support/env.ts` | `@praxis:config` |
| `src/jobs/worker.ts` | `@praxis:imports`, `@praxis:platform`, `@praxis:jobs` |

## Enforcement

- dependency-cruiser 18.9.1 checks the layer rules; config: `.dependency-cruiser.cjs`, written from `praxis.architecture.json`. Run `npm run lint:architecture`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Folder notes

Each of these folders has a `README.md` saying what belongs there:

- `src/modules/README.md`: modules layer
- `src/platform/README.md`: platform layer
- `src/http/README.md`: http layer

## Changing the architecture

- Change `praxis.architecture.json` deliberately, then run `npx praxiflow@2.0.0 sync` to rewrite these files and the enforcement config.
- Record why in `docs/decisions/`: copy `docs/decisions/template.md` to the next number.
