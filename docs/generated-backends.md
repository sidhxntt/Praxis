# How generated backend code ties together

This page traces runtime relationships inside generated outputs, for the three server stacks and the two serverless platforms. All five follow the conventions of the [backend layout contract](layout-contract.md); Praxis itself is not present at runtime: the running app does not depend on it. The generated CI and `verify` scripts call the pinned `npx praxiflow@<version>`.

For stack-specific directory maps, dependency wiring, lifecycle, capability integration, and extension points, use the canonical [Express](express-architecture.md), [Django/DRF](django-architecture.md), [Go/Gin](gin-architecture.md) and [serverless](serverless-architecture.md) architecture pages.

## At a glance

| | Express | Django/DRF | Go/Gin | Convex | Supabase |
| --- | --- | --- | --- | --- | --- |
| Composition root | `src/server.ts`, `src/app.ts` | `config/` | `cmd/api/main.go`, `routes.go` | the platform | the platform |
| Feature code | `src/modules/<f>/` | `modules/<f>/` | `internal/modules/<f>/` | `convex/<f>/` (`handler.ts` holds the logic) | `supabase/functions/<name>/` (`handler.ts`), SQL in `migrations/` |
| Data access | `repository.ts` (Prisma) | `repositories.py` (ORM) | `repository.go` (pgx) | `handler.ts` (`ctx.db`) | SQL with RLS, RPCs |
| Data contract | `prisma/schema.prisma` | Django models and migrations | `db/migrations/*.sql` | `convex/schema.ts` | `supabase/migrations/*.sql` |
| API contract | `openapi/openapi.yaml` | `openapi/openapi.yaml` (generated) | `openapi/openapi.yaml` | the generated Convex API | generated database types |
| Enforcement | dependency-cruiser | import-linter | go-arch-lint | ESLint rules | `doctor --architecture`, db lint, pgTAP |
| Local run | `docker compose up --wait` | the same | the same | `npx convex dev` | `supabase start` |

## Express backend (server.express)

```mermaid
flowchart TD
    Entry[src/server.ts composition root] --> Config[src/config loadConfig]
    Entry --> Lifecycle[src/platform/lifecycle]
    Lifecycle --> DB[platform/database: Prisma + pg]
    Lifecycle --> Cache[platform/cache: redis-cache]
    Entry --> App[src/app.ts createApp]
    App --> Health[/api/v1/health live, ready, startup/]
    App --> Middleware[request id, logs, headers, CORS, rate limits, body limit, idempotency]
    Middleware --> Router[src/http/router.ts under /api/v1]
    Router --> Modules[src/modules/feature: routes to service to repository]
    Modules --> DB
    Entry --> Shutdown[SIGTERM: not ready, drain, stop workers, stop adapters in reverse]
```

The composition root is the only file that reads the environment and wires adapters, middleware and modules together. Adapters start in order before the port opens and stop in reverse after the last request drained. Health is mounted before every other middleware; `/ready` answers 503 while the database (or Redis, with `redis-cache`) is down. Modules patch the standard anchors (`imports`, `config`, `platform`, `middleware`, `startup`, `shutdown`, `routes`, the config, OpenAPI, Prisma and Compose anchors), and authentication lives in `src/http/middleware/auth.ts` plus `src/modules/auth`. Migrations run as their own step (`migrate`, the image's `migrate` target, the Compose `migrate` service, the platforms' pre-deploy commands), never at API start.

Important invariants: dependency readiness happens before the server listens; shutdown stops accepting traffic and drains before closing shared clients; only `repository.ts` touches the database, enforced by the generated `.dependency-cruiser.cjs`.

## Django/DRF backend

```mermaid
flowchart TD
    Manage[manage.py / ASGI] --> Settings[config.settings]
    Settings --> Env[environment variables]
    Settings --> Apps[modules: feature Django apps]
    Apps --> API[DRF views and urls]
    API --> Services[services.py]
    Services --> Repos[repositories.py and models]
    Repos --> PG[(PostgreSQL)]
    API --> MW[core/http middleware: request id, limits, idempotency, auth]
    Celery[optional Celery worker] --> Tasks[task modules]
    Tasks --> Services
    Beat[optional Celery beat] --> Tasks
    Celery --> Redis[(Redis broker/cache)]
    Compose[Docker Compose] --> API
    Compose --> PG
    Compose --> Celery
    Compose --> Redis
```

`server.django` establishes the composition root (`config/`), the typed configuration (`core/config.py`), the platform adapters (`core/platform/`), the http layer (`core/http/`) and feature apps under `modules/`, with migrations, health, container files and tests (see [Django architecture](django-architecture.md)). Capability overlays add adapters, transport and feature modules in those layers. `infra.compose` adds only services required by resolved capabilities and wires them with health-conditioned dependencies.

Example request path with JWT and fine-grained authorization:

1. Gunicorn's Uvicorn worker receives the request through ASGI.
2. Django middleware establishes request context and telemetry.
3. JWT authentication validates the token and creates an authenticated principal.
4. authorization policy evaluates the principal/resource/action.
5. the DRF view calls the feature's `services.py`, which calls `repositories.py`.
6. ORM work is committed/rolled back by Django transaction semantics.
7. audit/telemetry hooks record the outcome when selected.

## Go/Gin backend

```mermaid
flowchart TD
    Main[cmd/api main] --> Config[configuration]
    Main --> DB[database pool]
    Main --> Router[Gin router]
    Router --> Middleware[middleware chain]
    Middleware --> Handlers[HTTP handlers]
    Handlers --> Services[domain services]
    Services --> Queries[query/repository layer]
    Queries --> PG[(PostgreSQL)]
    Main --> Signals[graceful shutdown]
    Worker[optional cmd/worker] --> Jobs[job services]
    Scheduler[optional cmd/scheduler] --> Jobs
    Jobs --> Redis[(Redis)]
```

`server.gin` provides explicit constructor wiring in the composition root (`cmd/api/main.go` and `cmd/api/routes.go`; [gin-architecture.md](gin-architecture.md)). Capability patches add imports, configuration, platform adapters registered with the lifecycle, middleware and module routes at named anchors. This is compile-time wiring: generated Go code directly owns the selected integrations; there is no plugin loader at runtime.

Example request path:

1. `cmd/api` loads validated environment configuration and dependencies.
2. Gin routes the request through recovery, request ID, logging, and selected auth/telemetry middleware.
3. a handler validates HTTP input and calls a service.
4. the service applies domain policy and calls typed database/integration interfaces.
5. the handler maps the result to an HTTP response.
6. signal handling drains the server before closing clients/pools.

## Infrastructure joins the application

```mermaid
flowchart LR
    Code[Generated application code] --> Image[Container image]
    Compose[Docker Compose] --> Image
    K8s[Kubernetes manifests] --> Image
    Terraform[Terraform] --> Cluster[Cloud cluster/services]
    Terraform --> Registry[Image registry]
    K8s --> Cluster
    K8s --> Managed[managed database/cache/secrets endpoints]
    Image --> Managed
```

Compose is developer/local production-shape wiring. Kubernetes expresses workload-level concerns. Terraform creates selected cloud foundations and managed services. They are related outputs but separate lifecycle tools; Terraform does not execute application migrations, and application code does not create cloud resources.

## Finding the exact generated file

1. Read the output's `ARCHITECTURE.md`. On every backend (Express, Django, Gin, Convex, Supabase) it is written from `praxis.architecture.json` (layers, rules, contracts, anchors); in a frontend-only project it lists what each composed module contributed. `praxis.config.json` records the choices and, in `modules`, the resolved module list.
2. To check that list against today's templates, reproduce `resolveModules(config)` using [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts), or run `praxiflow doctor` inside the project.
3. For each selected module, inspect matching entries in its `manifest.json`.
4. Follow the overlay `source` and output `scope`.
5. Search patches for the target file/anchor.
6. Confirm with the relevant generator test rather than relying on filenames alone.

Useful tests: [`cli/tests/generator/lifecycle.test.ts`](../cli/tests/generator/lifecycle.test.ts), [`cli/tests/generator/proRuntime.test.ts`](../cli/tests/generator/proRuntime.test.ts), and [`cli/tests/generator/proCapabilities.test.ts`](../cli/tests/generator/proCapabilities.test.ts).
