# Architecture — shop

This project's backend is Go + Gin, built on Praxis's server layout: one composition root, typed config, platform adapters, an HTTP layer, and feature modules that own their transport, logic and data access. Django, Express and Gin share this contract in their own idioms. `praxis.architecture.json` records the layers and rules below; Praxis 2.0.0 wrote this file from it.

## Layout

```text
cmd/
├── api/                composition root: main.go, routes.go
├── worker/             worker entry point (background-jobs)
└── scheduler/          scheduler entry point (scheduled-jobs)
internal/
├── config/             typed Config, Load()
├── platform/<adapter>/ database, cache, locks, idempotency, logger, lifecycle, …
├── http/               server.go, middleware, errors.go, health.go
├── modules/<feature>/  handler.go, service.go, repository.go, dto.go, errors.go, jobs.go, *_test.go
├── store/              sqlc output (generated)
└── api/                OpenAPI types (generated)
db/                     migrations/, queries/
openapi/openapi.yaml    the API contract
```

## Layers

A file belongs to the first layer whose paths match it. A layer may always import its own files.

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `cmd/api/**` | anything |
| `config` | `internal/config/**` | nothing outside itself |
| `platform` | `internal/platform/**` | config |
| `http` | `internal/http/**` | config, platform, generated |
| `modules` | `internal/modules/*/**` | config, platform, http, generated, other features through their public entry |
| `jobs` | `cmd/worker/**`, `cmd/scheduler/**` | config, platform, generated, modules through public entries |
| `generated` | `internal/store/**`, `internal/api/**` | nothing outside itself |
| `db` | `db/**` | nothing outside itself |

### Layer `root`

Composition root: cmd/api builds config, starts platform adapters in order, mounts module routes and handles signals. The only place modules are wired together.

- Paths: `cmd/api/**`
- May import: anything
- Imported by: nothing

Belongs here:

- main.go (startup and shutdown order) and routes.go (route registration).

Does not belong here:

- Business logic (it belongs in a module's service).

### Layer `config`

Reads and validates the environment once into a typed Config struct, with production guards.

- Paths: `internal/config/**`
- May import: nothing outside itself
- Imported by: root, platform, http, modules, jobs

Belongs here:

- The Config struct, Load() and its validation.

Does not belong here:

- os.Getenv anywhere else.
- Imports from any other internal package.

### Layer `platform`

Adapters to the outside world (database pool, cache, locks, idempotency, logger, telemetry) and the lifecycle (ordered Start/Stop with a context). No business logic.

- Paths: `internal/platform/**`
- May import: config
- Imported by: root, http, modules, jobs

Belongs here:

- One package per adapter under internal/platform/<adapter>/.
- internal/platform/lifecycle.

Does not belong here:

- Business rules.
- Imports from modules or http.

### Layer `http`

The Gin engine, middleware, error mapping to the envelope, and the health handlers. No business logic.

- Paths: `internal/http/**`
- May import: config, platform, generated
- Imported by: root, modules

Belongs here:

- server.go (engine and middleware), errors.go, health.go.

Does not belong here:

- Feature handlers (they belong in internal/modules/<feature>/handler.go).
- Imports from modules.

### Layer `modules`

Feature slices, one Go package each: handler (transport), service, repository, DTOs, errors, jobs and tests. Other modules use only its exported identifiers.

- Paths: `internal/modules/*/**`
- May import: config, platform, http, generated, other features through their public entry
- Imported by: root, jobs (public entry only)
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`

Belongs here:

- handler.go → service.go → repository.go, plus dto.go, errors.go, jobs.go and *_test.go.

Does not belong here:

- Exporting repository types: other modules call the exported service API.
- Queries outside repository.go.
- os.Getenv.

### Layer `jobs`

Worker and scheduler entry points that run tasks the modules define.

- Paths: `cmd/worker/**`, `cmd/scheduler/**`
- May import: config, platform, generated, modules through public entries
- Imported by: root

Belongs here:

- cmd/worker/main.go and cmd/scheduler/main.go.

Does not belong here:

- Task logic (it belongs in the owning module's jobs.go).

### Layer `generated`

Code generated from the contracts: sqlc queries (internal/store) and OpenAPI types (internal/api). Never edited by hand.

- Paths: `internal/store/**`, `internal/api/**`
- May import: nothing outside itself
- Imported by: root, http, modules, jobs

Belongs here:

- sqlc and oapi-codegen output.

Does not belong here:

- Hand edits: change db/queries or openapi/openapi.yaml and run make generate.

### Layer `db`

SQL migrations and the sqlc queries.

- Paths: `db/**`
- May import: nothing outside itself
- Imported by: root
- Generators: `npx praxiflow@2.0.0 add migration <name>`

Belongs here:

- db/migrations and db/queries.

Does not belong here:

- Editing an applied migration: add a new one.

## Dependency rules

1. Each feature lives in `internal/modules/<feature>/`.
2. Another feature is used only through its exported API; keep repository types unexported.
3. Call order inside a feature: `handler.go` → `service.go` → `repository.go`. A file imports only the next stage, never an earlier one and never one further down.
4. Data access (`internal/store`) happens only in `repository.go`.
5. Every feature has a test (`**/*_test.go`).
6. Only `internal/config/**` and `cmd/**` read the environment; everything else receives config.
7. `config`, `platform`, `http`, `generated` and `db` never import from `modules`.
8. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).

## Stack conventions

- Wire implementations explicitly in cmd/; there is no container or plugin discovery.
- Keep persistence behind narrow interfaces defined where they are used; close every dependency in reverse order.
- Update sqlc queries and migrations together, then run make generate.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| migrations | `db/migrations` |
| queries | `db/queries` |
| sqlc | `sqlc.yaml` |

## Anchors

| File | Anchors |
| --- | --- |
| `cmd/api/main.go` | `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:startup`, `@praxis:shutdown` |
| `cmd/api/routes.go` | `@praxis:imports`, `@praxis:routes` |
| `internal/http/server.go` | `@praxis:imports`, `@praxis:middleware` |
| `go.mod` | `@praxis:dependencies` |
| `openapi/openapi.yaml` | `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components` |

## Capabilities

No operational capabilities are selected.

## Enforcement

- go-arch-lint (github.com/fe3dback/go-arch-lint v1.19.3) checks the layer rules; config: `.go-arch-lint.yml`, written from `praxis.architecture.json`. Run `go-arch-lint check`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Decisions

Why the project is built this way: `docs/decisions/0001-architecture.md` and the records after it.
