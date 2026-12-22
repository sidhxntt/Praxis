# Architecture — shop

This project's backend is Go + Gin, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

```text
cmd/
├── api/                composition root: main.go (lifecycle, shutdown), routes.go (mounts modules)
├── migrate/            applies db/migrations, then exits (never at API start)
└── worker/ scheduler/ seed/   process entry points the capabilities add
internal/
├── config/             typed Config, Load(getenv), production guards
├── platform/<adapter>/ lifecycle, logger, database, locks, idempotency, …
├── http/               server.go (middleware order), errors.go, health.go, validation.go, pagination.go
└── modules/<feature>/  module.go, handler.go, service.go, repository.go, dto.go, errors.go, jobs.go, *_test.go
db/migrations/          SQL migrations (embedded into cmd/migrate)
openapi/openapi.yaml    the API contract
```

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `cmd/api/**`, `cmd/migrate/**` | anything |
| `config` | `internal/config/**` | nothing outside itself |
| `platform` | `internal/platform/**` | config |
| `http` | `internal/http/**` | config, platform |
| `modules` | `internal/modules/*/**` | config, platform, http, other features through their public entry |
| `jobs` | `cmd/worker/**`, `cmd/scheduler/**`, `cmd/seed/**` | config, platform, modules through public entries, db |
| `db` | `db/**` | nothing outside itself |

### Layer `root`

Composition root: cmd/api loads config, registers platform adapters with the lifecycle in order, builds the router, mounts module routes (routes.go) and handles signals; cmd/migrate applies the migrations. The only place modules are wired together.

- Paths: `cmd/api/**`, `cmd/migrate/**`
- May import: anything
- Imported by: nothing

Belongs here:

- main.go (startup and shutdown order), routes.go (the module dependencies and route registration), cmd/migrate/main.go.

Does not belong here:

- Business logic (it belongs in a module's service.go).

### Layer `config`

Reads and validates the environment once into a typed Config struct. Fails fast with the variable's name; production refuses unsafe defaults.

- Paths: `internal/config/**`
- May import: nothing outside itself
- Imported by: root, platform, http, modules, jobs

Belongs here:

- The Config struct, Load(getenv) and its validation.
- Production guards (secret length, placeholders, CORS, debug logging).

Does not belong here:

- os.Getenv anywhere else: pass config values in instead.
- Imports from any other internal package.

### Layer `platform`

Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency), one package each under internal/platform/<adapter>, and the lifecycle (ordered Start/Stop with a context). No business logic.

- Paths: `internal/platform/**`
- May import: config
- Imported by: root, http, modules, jobs

Belongs here:

- One package per external system with Name, Start and Stop.
- internal/platform/lifecycle: start in order, stop in reverse, each within a timeout.

Does not belong here:

- Business rules or feature types.
- Imports from modules or http.

### Layer `http`

The Gin engine, middleware (request ID, access log, security headers, CORS, rate limits, body limit, Idempotency-Key), the error envelope and the health probes. No business logic.

- Paths: `internal/http/**`
- May import: config, platform
- Imported by: root, modules

Belongs here:

- server.go (the engine and middleware order), errors.go (the envelope), health.go, validation.go, pagination.go.

Does not belong here:

- Feature handlers (they belong in internal/modules/<feature>/handler.go).
- Imports from modules: cmd/api mounts them.

### Layer `modules`

Feature slices, one Go package each: handler (transport), service (business logic), repository (data access), DTOs, errors, jobs and tests. Other modules use only its exported identifiers.

- Paths: `internal/modules/*/**`
- May import: config, platform, http, other features through their public entry
- Imported by: root, jobs (public entry only)
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`

Belongs here:

- handler.go → service.go → repository.go, plus dto.go, errors.go, jobs.go and *_test.go.
- module.go: Register (the routes) and the exported service API other modules may call.

Does not belong here:

- Queries outside repository.go.
- Exporting repository types: other modules call the exported service API.
- os.Getenv.

### Layer `jobs`

Worker, scheduler and seed entry points that run tasks the modules define.

- Paths: `cmd/worker/**`, `cmd/scheduler/**`, `cmd/seed/**`
- May import: config, platform, modules through public entries, db
- Imported by: root

Belongs here:

- cmd/worker/main.go, cmd/scheduler/main.go and cmd/seed/main.go.

Does not belong here:

- Task logic (it belongs in the owning module's jobs.go).

### Layer `db`

SQL migrations (db/migrations, golang-migrate file names), embedded into cmd/migrate by db/migrations.go.

- Paths: `db/**`
- May import: nothing outside itself
- Imported by: root, jobs
- Generators: `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- db/migrations/<version>_<name>.up.sql and .down.sql.

Does not belong here:

- Editing an applied migration: add a new one (praxiflow add migration <name>).

## Dependency rules

1. Each feature lives in `internal/modules/<feature>/`.
2. Another feature is used only through its exported API; keep repository types unexported.
3. Call order inside a feature: `handler.go` → `service.go` → `repository.go`. A file imports only the next stage, never an earlier one and never one further down.
4. Data access (`github.com/jackc/pgx/v5` and `internal/platform/database`) happens only in `repository.go`.
5. Every feature has a test (`*_test.go`).
6. Only `internal/config/**` and `cmd/**` read the environment; everything else receives config.
7. `config`, `platform`, `http` and `db` never import from `modules`.
8. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).

## Stack conventions

- Wire implementations explicitly in cmd/api; there is no container or plugin discovery.
- Handlers are transport only: bind with httpx.BindJSON, call the service, map the result; return errors with httpx.Fail.
- Register adapters with the lifecycle (internal/platform/lifecycle); never connect a client in a constructor or at package init.
- Every schema change is a new file in db/migrations (praxiflow add migration); cmd/migrate applies it, never the API.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| migrations | `db/migrations` |

## Anchors

| File | Anchors |
| --- | --- |
| `cmd/api/main.go` | `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:shutdown`, `@praxis:startup` |
| `cmd/api/routes.go` | `@praxis:imports`, `@praxis:module-dependencies`, `@praxis:routes` |
| `cmd/api/openapi_test.go` | `@praxis:config` |
| `internal/config/config.go` | `@praxis:config-shape`, `@praxis:config` |
| `internal/config/config_test.go` | `@praxis:config` |
| `internal/http/server.go` | `@praxis:imports`, `@praxis:middleware-first`, `@praxis:middleware` |
| `go.mod` | `@praxis:dependencies` |
| `openapi/openapi.yaml` | `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-responses`, `@praxis:openapi-components` |

## Capabilities

No operational capabilities are selected.

## Enforcement

- go-arch-lint (github.com/fe3dback/go-arch-lint v1.19.3) checks the layer rules; config: `.go-arch-lint.yml`, written from `praxis.architecture.json`. Run `go run github.com/fe3dback/go-arch-lint@v1.19.3 check`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
