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
| `golangci-lint run` | Lint |
| `go vet ./...` | Type check |
| `go-arch-lint check` | Check the layer rules (fails on a forbidden import) |
| `make migrate` | Apply committed migrations |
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
| `root` | `cmd/api/**` | anything |
| `config` | `internal/config/**` | nothing outside itself |
| `platform` | `internal/platform/**` | config |
| `http` | `internal/http/**` | config, platform, generated |
| `modules` | `internal/modules/*/**` | config, platform, http, generated, other features through their public entry |
| `jobs` | `cmd/worker/**`, `cmd/scheduler/**` | config, platform, generated, modules through public entries |
| `generated` | `internal/store/**`, `internal/api/**` | nothing outside itself |
| `db` | `db/**` | nothing outside itself |

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `internal/modules/<feature>/`.
- Another feature is used only through its exported API; keep repository types unexported.
- Call order inside a feature: `handler.go` → `service.go` → `repository.go`. A file imports only the next stage, never an earlier one and never one further down.
- Data access (`internal/store`) happens only in `repository.go`.
- Every feature has a test (`**/*_test.go`).
- Only `internal/config/**` and `cmd/**` read the environment; everything else receives config.
- `config`, `platform`, `http`, `generated` and `db` never import from `modules`.
- Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test enforces it).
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

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

| File | Anchors |
| --- | --- |
| `cmd/api/main.go` | `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:startup`, `@praxis:shutdown` |
| `cmd/api/routes.go` | `@praxis:imports`, `@praxis:routes` |
| `internal/http/server.go` | `@praxis:imports`, `@praxis:middleware` |
| `go.mod` | `@praxis:dependencies` |
| `openapi/openapi.yaml` | `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components` |

## Enforcement

- go-arch-lint (github.com/fe3dback/go-arch-lint v1.19.3) checks the layer rules; config: `.go-arch-lint.yml`, written from `praxis.architecture.json`. Run `go-arch-lint check`.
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
