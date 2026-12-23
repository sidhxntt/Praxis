# AGENTS.md — shop

Instructions for coding agents (and people) working in this repository. Praxis 2.0.0 wrote this file from `praxis.architecture.json`, the machine-readable architecture record. `npx praxiflow@2.0.0 sync` rewrites it when the record changes and leaves it alone once you edit it by hand (`npx praxiflow@2.0.0 sync --force` rewrites it anyway). `ARCHITECTURE.md` explains the layout.

## Before you finish

- Run `npx praxiflow@2.0.0 verify` and fix every finding; each one names the rule, the file, the line and the fix.
- Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.
- Unsure where a file goes or what it may import? Run `npx praxiflow@2.0.0 explain <path>` (add `--json` for a machine-readable answer).
- `npx praxiflow@2.0.0 status` shows drift, stale agent files and the command to run next.

## Stack

- Backend: Go + Gin (server architecture)
- Capabilities: none
- Features: none yet (add one with the resource generator)
- Backend dependencies: Go modules (go.mod, go.sum).

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `go run ./cmd/api` | Start the development server (or the local platform stack) with reload |
| `go test -race ./...` | Run the tests |
| `go test -race -tags integration ./...` | Run the integration tests against PostgreSQL at DATABASE_URL |
| `go run github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.16.0 run` | Lint |
| `go vet ./... && go vet -tags integration ./...` | Type check |
| `go run github.com/fe3dback/go-arch-lint@v1.19.3 check` | Check the layer rules (fails on a forbidden import) |
| `go test -run 'TestOpenAPIDescribesEveryRoute\|TestEveryRouteIsUnderTheAPIPrefix' ./cmd/api` | Check openapi/openapi.yaml against the routes the router serves |
| `go run ./cmd/migrate` | Apply committed migrations |
| `npx praxiflow@2.0.0 verify` | Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish |

## Generators

| Command | Writes |
| --- | --- |
| `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]` | a feature module (handler, service, repository, DTOs, errors and tests), the model and a migration, the OpenAPI paths and schemas, the route registration at the routes anchor, and the record's features |
| `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>` | a handler, a service function, a request/response schema, the OpenAPI entry and a test in an existing module |
| `npx praxiflow@2.0.0 add migration <name>` | an empty migration in the stack's migration tool |

## Layers

| Layer | Paths | May import |
| --- | --- | --- |
| `root` | `cmd/api/**`, `cmd/migrate/**` | anything |
| `config` | `internal/config/**` | nothing outside itself |
| `platform` | `internal/platform/**` | config |
| `http` | `internal/http/**` | config, platform |
| `modules` | `internal/modules/*/**` | config, platform, http, other features through their public entry |
| `jobs` | `cmd/worker/**`, `cmd/scheduler/**`, `cmd/seed/**` | config, platform, modules through public entries, db |
| `db` | `db/**` | nothing outside itself |

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `internal/modules/<feature>/`.
- Another feature is used only through its exported API; keep repository types unexported.
- Call order inside a feature: `handler.go` → `service.go` → `repository.go`. A file imports only the next stage, never an earlier one and never one further down.
- Data access (`github.com/jackc/pgx/v5` and `internal/platform/database`) happens only in `repository.go`.
- Every feature has a test (`*_test.go`).
- Only `internal/config/**` and `cmd/**` read the environment; everything else receives config.
- `config`, `platform`, `http` and `db` never import from `modules`.
- Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).
- Wire implementations explicitly in cmd/api; there is no container or plugin discovery.
- Handlers are transport only: bind with httpx.BindJSON, call the service, map the result; return errors with httpx.Fail.
- Register adapters with the lifecycle (internal/platform/lifecycle); never connect a client in a constructor or at package init.
- Every schema change is a new file in db/migrations (praxiflow add migration); cmd/migrate applies it, never the API.

## Contracts

| Contract | Path |
| --- | --- |
| openapi | `openapi/openapi.yaml` |
| migrations | `db/migrations` |

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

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

## Enforcement

- go-arch-lint (github.com/fe3dback/go-arch-lint v1.19.3) checks the layer rules; config: `.go-arch-lint.yml`, written from `praxis.architecture.json`. Run `go run github.com/fe3dback/go-arch-lint@v1.19.3 check`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Folder notes

Each of these folders has a `README.md` saying what belongs there:

- `internal/modules/README.md`: modules layer
- `internal/platform/README.md`: platform layer
- `internal/http/README.md`: http layer

## Changing the architecture

- Change `praxis.architecture.json` deliberately, then run `npx praxiflow@2.0.0 sync` to rewrite these files and the enforcement config.
- Record why in `docs/decisions/`: copy `docs/decisions/template.md` to the next number.
