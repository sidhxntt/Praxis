# Go and Gin architecture

The Gin stack (`server.gin`) follows the [backend layout contract](layout-contract.md) in Go's idiom: one composition root, typed configuration, platform adapters with an ordered lifecycle, an HTTP layer with the production baseline, and feature modules. Express is the reference implementation; Gin expresses the same layers, rules, anchors and contracts with structs, interfaces, constructors and explicit wiring. There is no container and no plugin discovery.

## Before you start

You need Go 1.27 and Docker; a full-stack project also needs Node.js 24. Commit `go.sum` (`make deps` writes it): CI refuses to run without it. `make module MODULE=github.com/your-org/name` renames the Go module to your own path. Gin has no Clerk or Supabase Auth in this build, and `praxiflow add` offers it no deployment target or landing-page template after creation, so choose those when you create the project. Praxis writes the architecture, not your product; its checks report mistakes and block nothing. See [What is left for you](server-backends.md#what-is-left-for-you).

## Generated directory map

```text
cmd/
  api/main.go          composition root: config, logger, lifecycle, router, listen, shutdown
  api/routes.go        the module dependencies and every module's Register call
  api/openapi_test.go  the contract test: openapi/openapi.yaml against the router
  migrate/main.go      applies db/migrations (embedded), then exits
  worker/ scheduler/ seed/   process entry points the capabilities add
internal/
  config/              typed Config, Load(getenv), production guards
  platform/<adapter>/  lifecycle, logger, database, locks, idempotency, cache, queue, ...
  http/                package httpx: server.go (middleware order), errors.go, health.go,
                       validation.go, pagination.go, limits.go, idempotency.go, security.go
  modules/<feature>/   module.go, handler.go, service.go, repository.go, dto.go, errors.go,
                       jobs.go, *_test.go
db/
  migrations.go        embeds migrations/*.sql into cmd/migrate
  migrations/          <version>_<name>.up.sql (and .down.sql, for rolling back by hand)
openapi/openapi.yaml
.go-arch-lint.yml      the layer rules, written from praxis.architecture.json
.golangci.yml
praxis.architecture.json  AGENTS.md  ARCHITECTURE.md  CLAUDE.md
Dockerfile  docker-compose.yml  Makefile  go.mod  go.sum
```

## Runtime entry points

One `go build ./cmd/...` writes every binary into the image: `/api` (the HTTP server; `/api healthcheck` is the container HEALTHCHECK, probing the live endpoint on `PORT`), `/migrate` (applies the embedded migrations, then exits), and with the capabilities `/worker` (background jobs), `/scheduler` (scheduled jobs) and `/seed` (idempotent seed data). Locally, `go run ./cmd/api` and `go run ./cmd/migrate` run the same code.

## Request lifecycle

`httpx.New` registers recovery, then the capability middleware that must see every request at the `middleware-first` anchor (metrics, traces), then the health probes, so `/api/v1/health/{live,ready,startup}` (no trailing slash) never depend on what follows. Then, in order: request ID (kept from trusted proxies only), access log, the error envelope, security headers (HSTS in production), the CORS allow-list, the global rate limit and the stricter one under `/api/v1/auth`, the body limit, `Idempotency-Key`, and the capability middleware at the `middleware` anchor (Sentry, audit). Module routes are mounted after `httpx.New` returns, because Gin applies `Use` only to routes registered later.

A request reaches a module's handler, which binds and validates the body (`httpx.BindJSON` refuses unknown fields), calls the service and writes the response; the service holds the rules and calls the repository; only `repository.go` touches PostgreSQL. A failure is an `*httpx.Error`, written as the shared envelope `{"error": {"status", "code", "message", "details"?, "requestId"}}`. Lists are cursor-paginated (`?limit=&cursor=`, `{"items": [...], "nextCursor": ... | null}`). `Idempotency-Key` is backed by PostgreSQL: a fingerprint of method, path and body, the stored status and body replayed for the same request, 409 on a reused key or one still in progress, and expiry after `IDEMPOTENCY_TTL_SECONDS`.

## Dependency wiring

| Layer | Paths | May import |
| --- | --- | --- |
| root | `cmd/api/**`, `cmd/migrate/**` | everything |
| config | `internal/config/**` | nothing |
| platform | `internal/platform/**` | config |
| http | `internal/http/**` | config, platform |
| modules | `internal/modules/*/**` | config, platform, http, other modules' exported identifiers |
| jobs | `cmd/worker/**`, `cmd/scheduler/**`, `cmd/seed/**` | config, platform, modules, db |
| db | `db/**` | nothing |

`cmd/api/routes.go` builds each module with its constructors (`orders.NewService(orders.NewRepository(deps.DB))`) and calls its `Register`. `internal/http` never imports a module: what the HTTP layer needs from one (the auth module's token verifier, the roles module's role reader) is an interface the HTTP layer defines (`httpx.Verifier`, `httpx.RolesOf`), filled in by `cmd/api`. Only `internal/config` and `cmd/` read the environment. `go-arch-lint` enforces the import rules (`make architecture`); its deep scan is off, because passing a module's value into an HTTP function is how the layers stay apart in Go. `praxiflow doctor --architecture` checks the same imports with the file and line, data access outside `repository.go` (the import of pgx, and a query through a connection that was passed in), environment reads outside config, the anchors, and the OpenAPI document against the routes it reads from `cmd/api/routes.go` and each module's `Register`.

## Startup, readiness, and shutdown

`cmd/api/main.go` loads the configuration (a wrong value stops the process with the variable's name), builds the logger and the lifecycle, registers the database, the idempotency purger and every capability adapter (cache, queue, search, events, storage, flags, telemetry, Sentry) with the lifecycle, adds the readiness checks (database, cache, queue, search, events), builds the router and starts the adapters in order. Only then does it listen and mark the startup probe ready; `/api/v1/health/ready` runs every readiness check within `HEALTH_CHECK_TIMEOUT_MS` and answers 503 while one fails. On SIGTERM or SIGINT it marks itself not ready, drains in-flight requests for up to `SHUTDOWN_DRAIN_TIMEOUT_MS`, stops workers at the shutdown anchor, stops the adapters in reverse order (each within `SHUTDOWN_TASK_TIMEOUT_MS`) and exits 0. A second signal is logged and does not start a second shutdown. On Kubernetes the API container's preStop hook (the kubelet's `sleep` action, 5 seconds; the distroless image has no `sleep` binary) runs before the signal, while the endpoints drop the pod, inside the Deployment's 45-second termination grace period.

Migrations never run at API start: `cmd/migrate` applies them, as Compose's one-shot `migrate` service and the Kubernetes migrate init container do. It takes an advisory lock, records each version in `schema_versions` and applies each file in its own transaction.

A project that was adopted (`praxiflow adopt`) keeps the migration tool it had, goose or golang-migrate, and that tool's table: a live database has its history there, and Praxis's migrator would apply it again. `praxis.architecture.json` names it under `migrationTool`; `internal/platform/database/migrate.go` has the same functions over that tool; `praxiflow add` writes every migration in its format, numbered the way the project numbers them, after the last one. Praxis's Idempotency store, `X-Request-ID` header, limits and pool settings are left out of such a project's `cmd/api` (`httpx.Without`): it had none of them. Such a project also keeps its own Go module path, and what Praxis writes later imports the packages by it (`cli/src/lifecycle/goProject.ts`).

## Capability integration

Each capability's Gin overlay is `files/gin` in its `pro.capability.<id>` folder, selected by `"stack": "gin"` in the manifest, and adds code at the anchors: its settings in their own file in `internal/config` (`config-shape`, `config`), an adapter in `internal/platform/<adapter>` registered with the lifecycle at the `platform` anchor of `cmd/api/main.go`, HTTP middleware at the `internal/http/server.go` anchors, a module mounted at `routes` in `cmd/api/routes.go`, its operations at the `openapi-*` anchors, its dependencies at `// @praxis:dependencies` in `go.mod`, and its SQL as the next migration. The variable names are the ones every Praxis server stack uses (`DATABASE_URL`, `REDIS_URL`, `JWT_SIGNING_KEY`, `CORS_ORIGIN`, `TRUSTED_PROXIES`, `RATE_LIMIT_*`, `HTTP_*_TIMEOUT_MS`, `IDEMPOTENCY_TTL_SECONDS`, `SHUTDOWN_*_TIMEOUT_MS`, ...). `PORT` is the listen port; `HTTP_ADDRESS` is accepted as an alias. `APP_ENV` selects development, test or production; production refuses a missing `DATABASE_URL`, secrets and signing keys under 32 characters, example placeholders, `*` CORS and debug logging.

## Infrastructure relationship

Compose, Kubernetes and Terraform come from the language-neutral `infra.*` templates with Gin's row of the parameter table (`cli/src/composer/infrastructure.ts`): port 8080, the API image's `/migrate` as the migration runner (a one-shot Compose service the API waits for, an init container of the Kubernetes Deployment), `/worker` and `/scheduler` as the job processes, and `/api healthcheck` for their health. Compose reads `.env` and runs the API with `APP_ENV=development`; Kubernetes runs it with `APP_ENV=production` and secrets from the cluster or the cloud's secret store.

## Extension points

`praxiflow add resource <name> --fields ...` writes a module (module, handler, service, repository, DTOs, errors, a unit test on an in-memory store and an integration test against PostgreSQL), a SQL migration from the fields, the OpenAPI paths and schemas, and the `Register` call in `cmd/api/routes.go`. `add endpoint`, `add job` and `add migration` add to a generated module, the worker and the scheduler, and `db/migrations`. Gin refuses two routes whose parameters at the same place have different names, so the generators refuse them first. Hand-written code follows the same layout; `npx praxiflow explain <path>` says what belongs in a file.

A Gin project Praxis 1.x wrote has `internal/httpserver` and the `migrate/migrate` job. It is not restructured in place: `praxiflow doctor` warns once (`gin-layout-1x`), still checks the known defects of `pro.core` and `pro.gin` for the version that wrote it, and `doctor --fix` applies those fixes only. To move to this layout, run `praxiflow upgrade`, which lists each file with where it goes (`internal/httpserver/` to `internal/http/`, the adapters to `internal/platform/`, feature packages to `internal/modules/`), then `praxiflow upgrade --out <dir>` to generate the 2.0 project from the same configuration into a new folder, and move the code across ([Migration from 1.x](migration-from-1x.md)).

## Authoritative sources and tests

- Template: [`cli/templates/server.gin`](../cli/templates/server.gin); capability overlays: `cli/templates/pro.capability.*/files/gin`.
- Layers, anchors and commands: the Gin descriptor in [`cli/src/foundation/stacks.ts`](../cli/src/foundation/stacks.ts); generators: [`cli/src/generators/gin`](../cli/src/generators/gin).
- Tests: `cli/tests/generator/serverGinTemplate.test.ts`, the capability and stack generator tests (`cli/tests/generator/pro*.test.ts`, named after the 1.x module family), `cli/tests/foundation` (Gin snapshots), and the runtime harness targets `pro-go-*` and `compose-pro-go-*` (`cli/scripts/runtime/targets.mjs`).

```sh
go test -race ./...                       # unit, health and contract tests
go test -race -tags integration ./...     # against PostgreSQL at DATABASE_URL
make lint architecture
npx praxiflow verify                      # all of it, then the Compose stack and the capability probes
```
