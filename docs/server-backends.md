# Server backends

`--architecture server` gives a backend in one of three stacks, each on the [backend layout contract](layout-contract.md) with the full production baseline and PostgreSQL:

| Stack | `--stack` | Module | Runtime | Data | Jobs |
| --- | --- | --- | --- | --- | --- |
| TypeScript + Express | `express` | `server.express` | Node 24, pino, zod | Prisma 7 with the pg driver adapter | BullMQ on Redis |
| Python + Django/DRF | `django` | `server.django` | Gunicorn with Uvicorn workers (ASGI) | Django ORM and migrations | Celery worker and beat |
| Go + Gin | `gin` | `server.gin` | one static binary per process, slog | pgx, SQL migrations applied by `cmd/migrate` | Go worker and scheduler |

There is no thin variant: every stack has the same layers, health probes, error envelope, limits, idempotency, locks, migrations discipline, container rules and CI. Detailed runtime guides: [Express](express-architecture.md), [Django/DRF](django-architecture.md), [Go/Gin](gin-architecture.md); the operational pieces: [capabilities](capability-architecture.md), [Compose](compose-architecture.md), [Kubernetes](kubernetes-architecture.md) and [Terraform](terraform-architecture.md).

## What each stack offers in this build

| | Express | Django | Gin |
| --- | --- | --- | --- |
| Shapes | backend, full-stack with any of the five frontends | the same, in `backend/` beside `frontend/` | the same, in `backend/` beside `frontend/` |
| Authentication | none, JWT, Clerk, Supabase Auth; + social sign-in, + fine-grained permissions | none, JWT; + social, + fine-grained | none, JWT; + social, + fine-grained |
| Capabilities | all 29 | all 29 | all 29 |
| Infrastructure | Compose; + Kubernetes; + Terraform on AWS, Azure or GCP | the same | the same |
| Deploy targets | Docker, Railway, Render | Docker, Render; Railway beside a frontend | Docker, Render; Railway beside a frontend |
| Package manager | npm, pnpm, Yarn 1 or Bun | PDM (`pdm.lock`) | Go modules (`go.sum`) |

Clerk and Supabase Auth on Django and Gin are not available yet in this build: the CLI stops before writing anything, with exit code 2, the `--json` error code `not_available` and the reason, and `praxiflow options` lists them under `constraints.notAvailableYet`. Railway for a Django or Gin backend on its own is refused by a compatibility rule (exit code 2, `--json` code `usage`): Praxis writes the Railway project as code that the `railway` npm package runs, and such a project has no Node parts; choose Render or Docker, or a full-stack project.

## What Praxis does not do

It writes the architecture of a backend, not your product. It creates no accounts, sets no production secrets and deploys nothing. Its rules are enforced by lint, tests, `doctor`, `verify` and CI, which report mistakes; there are no hooks and no blocked commands.

## Resolution model

```mermaid
flowchart TD
    Answers[stack, auth, capabilities, infrastructure] --> Closure[capability closure]
    Closure --> Effective[resolved capabilities in canonical order]
    Stack[express, django or gin] --> StackModule[server.express / server.django / server.gin]
    StackModule --> DB[database.postgres]
    DB --> Auth[auth.*]
    Auth --> Caps[capability.* for each resolved capability]
    Effective --> Caps
    Caps --> Compose[infra.compose always]
    Compose --> K8s{kubernetes resolved?}
    K8s -->|yes| KM[infra.kubernetes]
    Compose --> TF{terraform resolved?}
    TF -->|yes| Shared[infra.terraform.shared + aws / azure / gcp]
    KM --> Foundation[foundation.core]
    Shared --> Foundation
    Compose --> Foundation
```

Capabilities express outcomes, not vendor questionnaires. Each capability module holds one overlay per stack, selected by `stack`, so `background-jobs` is BullMQ on Express, Celery on Django and a Go worker on Gin without changing its name. The parameters that differ per stack in Compose, Kubernetes and Terraform (image, port, migrate command, health check, worker and scheduler commands, environment) are one table, [`cli/src/composer/infrastructure.ts`](../cli/src/composer/infrastructure.ts), so the infrastructure templates are shared by all three stacks.

## Capability implications

| Requested | Implied prerequisites |
| --- | --- |
| `fine-grained-auth` | `jwt-auth` |
| `background-jobs` | `redis-cache` |
| `scheduled-jobs` | `background-jobs` → `redis-cache` |
| `email-tasks` | `background-jobs` → `redis-cache` |
| `realtime` | `redis-cache` |
| `synthetic-monitoring` | `prometheus` |
| `terraform` | Kubernetes, autoscaling, high availability, edge protection, database resilience, cloud secrets |
| `autoscaling`, `high-availability`, `cloud-secrets` | `kubernetes` (their output is Kubernetes manifests) |
| `edge-protection`, `database-resilience`, `disaster-recovery` | `terraform` → Kubernetes and the rest of the Terraform set (their output is cloud infrastructure) |

Every capability must change the generated project; the generator tests compose each capability with and without itself and fail if the output is identical. The builder offers the Kubernetes reliability options (pre-ticked) only after Kubernetes is chosen, and multi-region disaster recovery only after Terraform is chosen. Authentication capabilities are answered by the authentication question (`--auth jwt`, `--auth-options social,fine-grained`) and Kubernetes and Terraform by the infrastructure question (`--infrastructure`, `--cloud`); listing them in `--capabilities` still works.

The implication graph and canonical order are in [`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts). `resolved` is recomputed and verified on every load, never trusted.

## Composition order

1. `workspace.fullstack` in a full-stack project, then the frontend modules (they compose right after the workspace, because the stack patches files the frontend writes).
2. The stack: `server.express`, `server.django` or `server.gin`.
3. `database.postgres` and the auth modules.
4. `capability.<id>` for each resolved capability, in canonical order.
5. `infra.compose` always; `infra.kubernetes` and `infra.terraform.shared` + the cloud when resolved.
6. `foundation.core`: the architecture record, the agent files and the enforcement config, written from the resolved set.
7. `deployment.*`.

## Output layers

| Layer | Express | Django/DRF | Go/Gin |
| --- | --- | --- | --- |
| HTTP API | Express 5 app from `createApp`, served by `src/server.ts` | DRF views on ASGI | Gin router built by `httpx.New` |
| Persistence | PostgreSQL through Prisma; migrations by `prisma migrate deploy` | PostgreSQL through the ORM; `manage.py migrate` | PostgreSQL through pgx; `cmd/migrate` with `schema_versions` |
| Configuration | `src/config` (zod) | `core/config.py` | `internal/config` |
| Health | `/api/v1/health/{live,ready,startup}` | the same paths and bodies | the same paths and bodies |
| Worker / scheduler | `src/jobs/worker.ts`, `src/jobs/scheduler.ts` | Celery worker and beat | `cmd/worker`, `cmd/scheduler` |
| API contract | `openapi/openapi.yaml` by hand, checked against the router | generated by drf-spectacular and committed (`pdm run schema-check`) | by hand, checked by `TestOpenAPIDescribesEveryRoute` |
| Architecture check | dependency-cruiser | import-linter | go-arch-lint |
| Local topology | Docker Compose | Docker Compose | Docker Compose |
| Orchestration and cloud | optional Kubernetes and Terraform | the same | the same |

## Runtime behaviour worth knowing

- **Migrations never run at web start.** Compose runs a one-shot `migrate` service from the API image that the API waits for (`service_completed_successfully`); Kubernetes runs the same command in an init container; Railway and Render run it as the pre-deploy command.
- **Health** is registered before every other middleware, so probes never depend on auth or services. `/ready` answers 503 while a registered check fails, and during startup and shutdown: the database and Redis on every stack; on Express and Gin also the queue, the search cluster and the Kafka broker the capabilities add; on Express also the object-storage bucket.
- **Containers** run as numeric non-root users and carry a `HEALTHCHECK` on the live probe (`node dist/server.js healthcheck`, `python -m config.healthcheck`, `/api healthcheck`), so the composition root stays the only reader of the environment.
- **Images install from the lockfile.** Express uses the package manager's frozen install; Django `pdm install --check --frozen-lockfile --prod`; Go `GOFLAGS=-mod=readonly`. The install step after generation writes the lockfile.
- **Local Compose** publishes every port on `127.0.0.1` only and creates the Kafka topic before the API starts (`kafka-init`). Nginx hides `/metrics` from public traffic.
- **JWT** on all three stacks: register and login (on Django, `auth/token` is the login and there is no register endpoint), `GET /api/v1/me`, `token/refresh` (single-use refresh tokens; on Express and Gin, rotation under concurrent requests is decided by one statement) and `token/revoke`. In production, the API refuses to start without a 32-character `JWT_SIGNING_KEY`.
- **Social sign-in** on Express and Gin (Django uses django-allauth) generates its own OAuth `state` and a PKCE challenge, sealed in an HttpOnly cookie with `SESSION_SECRET` (32 characters or more outside development).
- **Realtime** rooms (`/ws/v1/rooms/{room}`) are public broadcast channels with an origin allow-list (`WEBSOCKET_ORIGINS`); add an authorization check before accepting the socket for private rooms.
- **Feature flags** read `FEATURE_FLAGS` (`name=true,other=false`) into an OpenFeature in-memory provider on Express and Gin; Django uses django-waffle's database-managed flags.

## Generated CI and updates

Every server backend ships `.github/workflows/ci.yml` (in a full-stack project, a path-filtered `backend.yml` beside the frontend's workflow) with actions pinned to commit SHAs:

| Step | Express | Django | Gin |
| --- | --- | --- | --- |
| Secrets | Gitleaks | Gitleaks | Gitleaks |
| Format, lint, types | Prettier, ESLint, `tsc` | ruff format and check, mypy | gofmt, go vet, golangci-lint (pinned) |
| Architecture | dependency-cruiser | import-linter | go-arch-lint |
| Tests | unit, contract, PostgreSQL integration, a migration drift check | pytest on PostgreSQL, `makemigrations --check`, `check --deploy` | `go test -race`, integration tests |
| Dependencies and SAST | npm audit, Semgrep | pip-audit, bandit | govulncheck, gosec |
| Image and infrastructure | Trivy, Checkov with `.checkov.yaml`, a Syft SBOM | the same | the same |
| Praxis | `praxiflow doctor`, `praxiflow verify --fast` | the same | the same |

`.github/dependabot.yml` asks for weekly updates of the package ecosystem, GitHub Actions and Docker. `.checkov.yaml` lists the Checkov findings Praxis accepts in the files it generated, each with its reason, from [`cli/src/generator/checkov-accepted.json`](../cli/src/generator/checkov-accepted.json), the same list the runtime harness reads. golangci-lint is pinned in the workflow so a new release cannot fail an untouched project; Trivy ignores findings with no fixed version, and fails on every finding that has one.

## What is left for you

- Write the business rules, data model and authorization for your features.
- Run the first install and commit the lockfile (`package-lock.json` or its equivalent, `pdm.lock`, `go.sum`): CI and the images install only from it.
- Set the secrets and service addresses `.env.example` names, locally and in production. The ones left blank there (such as `JWT_SIGNING_KEY`) have no default in production.
- Choose a database password, host and domain with TLS, and provide the managed services your capabilities need (Redis, SMTP, S3 storage, Elasticsearch, Kafka, Sentry).
- Push to your own GitHub repository and turn on branch protection if a failing check should stop a merge. A repository owned by an organisation also needs a `GITLEAKS_LICENSE` secret passed to the Gitleaks step ([gitleaks-action](https://github.com/gitleaks/gitleaks-action)).
- Connect the deploy target (Docker host, Railway or Render) in your own account.

## Production readiness

A server backend from Praxis is a strong starting repository with executable operational wiring. It cannot prove that an application is production-ready for a particular organization. You still own secret provisioning, cloud account policy, data classification, capacity planning, restore drills, penetration testing and dependency maintenance.

## Authoritative sources

- Capabilities and implications: [`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts)
- Validation (schema version 4): [`cli/src/config/schema.ts`](../cli/src/config/schema.ts), [`cli/src/config/v4.ts`](../cli/src/config/v4.ts)
- Resolver and what this build can compose: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts), [`cli/src/config/transition.ts`](../cli/src/config/transition.ts)
- Stack modules: [`cli/templates/server.express/`](../cli/templates/server.express/), [`cli/templates/server.django/`](../cli/templates/server.django/), [`cli/templates/server.gin/`](../cli/templates/server.gin/)
- Cross-stack conformance: [`cli/tests/generator/crossStackConformance.test.ts`](../cli/tests/generator/crossStackConformance.test.ts)
