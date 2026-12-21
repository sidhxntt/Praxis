# Go and Gin Praxis Pro architecture

The Go stack uses explicit compile-time dependency wiring. It is not a classical inheritance architecture: structs hold dependencies, interfaces define boundaries, constructors assemble implementations, Gin handlers own HTTP transport, services own policy, and query/repository code owns persistence.

## Generated directory map

```text
cmd/api/main.go
cmd/worker/            # background jobs
cmd/scheduler/         # scheduled jobs
cmd/seed/              # seed data
internal/
  config/
  database/
  httpserver/
  ...selected services/integrations
db/
  migrations/
  queries/
openapi/openapi.yaml
go.mod
go.sum                 # written by go mod tidy; commit it
sqlc.yaml
Makefile               # deps, generate, test, check, module
Dockerfile             # builds read-only from go.sum
docker-compose.yml
.checkov.yaml          # Checkov findings accepted for this project's modules
k8s/                   # when selected
infra/terraform/       # when selected
```

## Runtime entry points

`cmd/api/main.go` loads configuration, constructs pools/clients/services, creates the Gin router, starts HTTP, and coordinates signals. `/api healthcheck` probes the API's own `/api/v1/health/live` on the port in `HTTP_ADDRESS` (default `:8080`); the Compose health check runs it, because the distroless image has no shell or `wget`. Capability modules may add `cmd/worker`, `cmd/scheduler` and `cmd/seed`. SQL migrations and sqlc queries form the persistence boundary.

`go.sum` pins every module. Generation's install step (`go mod tidy`) writes it; with `--no-install`, run `go mod tidy` before the first build. The Dockerfile sets `GOFLAGS=-mod=readonly`, copies `go.mod` and `go.sum`, runs `go mod download` and `go mod verify`, and stops when `go.sum` is missing; it never runs `go mod tidy`. CI fails when `go.sum` is missing or `go mod tidy -diff` reports a change. CI sets up an exact Go patch release (the newest 1.26 release when this was written, since `govulncheck` reports the standard-library vulnerabilities of older ones as reachable) and runs golangci-lint at the exact version under its `version:` key. `go.mod`'s second `require` block lists minimum patched versions of transitive modules, among them chi 5.5.0, which goth (social login) would otherwise pull in at 5.2.2, a version Trivy reports.

## Request lifecycle

```mermaid
flowchart LR
    Client --> Gin
    Gin --> Middleware
    Middleware --> Handler
    Handler --> Service
    Service --> Interface[typed repository/integration interface]
    Interface --> SQLC[sqlc query implementation]
    SQLC --> PostgreSQL
    Service --> Handler
    Handler --> Response
```

Recovery, request ID, structured logging, and selected auth/telemetry middleware run before handlers. Handlers validate/map transport data, services apply domain policy, and typed interfaces isolate persistence/integration details.

## Dependency wiring

Praxis patches named anchors in `cmd/api/main.go` and router construction. Generated constructors create selected clients and pass them explicitly; there is no reflection-based container or runtime plugin discovery. Capability closure ensures prerequisites such as Redis are constructed before workers/realtime features that use them.

## Startup, readiness, and shutdown

Configuration and dependencies are validated before the HTTP listener becomes ready. Database migrations remain an explicit step: golang-migrate runs `db/migrations` as the `migrate` service in Compose and as an init container in Kubernetes. Signal handling drains the HTTP server with a deadline, then closes workers, clients, and pools. Separate worker/scheduler commands own separate signal lifecycles in Compose/Kubernetes.

## Capability integration

JWT middleware authenticates requests; policy services implement fine-grained authorization. Redis, jobs, schedules, storage, search, Kafka, realtime, flags, observability, resilience, and infrastructure capabilities add typed packages and constructor wiring. Compile failures expose incomplete wiring early.

## Infrastructure relationship

Compose includes API, PostgreSQL, and selected supporting services/commands. Kubernetes defines independent API, worker, scheduler and dependency workloads; migrations run in the API pod's init container. Terraform creates cloud infrastructure selected for the same resolved capabilities but does not compile Go, apply migrations, or apply Kubernetes resources.

## Extension points

Add handlers through the router and describe each route in `openapi/openapi.yaml` in the same change: the generated `TestOpenAPIDescribesEveryRoute` compares gin's route table with the file's paths, and capability templates patch their operations in at the `@praxis:openapi-*` anchors. Keep business policy in services, define narrow interfaces at their consumer, generate query implementations with sqlc, and wire dependencies in entry points. Template changes must keep constructors, shutdown ownership, Compose services, probes, and tests consistent.

## Authoritative sources and tests

- Stack: [`cli/templates/pro.gin/`](../cli/templates/pro.gin/)
- Core: [`cli/templates/pro.core/`](../cli/templates/pro.core/)
- Capability examples: [`cli/templates/pro.capability.jwt-auth/`](../cli/templates/pro.capability.jwt-auth/), [`pro.capability.redis-cache/`](../cli/templates/pro.capability.redis-cache/)
- Runtime contracts: [`cli/tests/generator/proRuntime.test.ts`](../cli/tests/generator/proRuntime.test.ts)
- Capability contracts: [`cli/tests/generator/proCapabilities.test.ts`](../cli/tests/generator/proCapabilities.test.ts)
