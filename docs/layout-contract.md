# Backend layout contract

Every Praxis server backend (Express, Django/DRF and Go/Gin) follows the same **layers, dependency rules, anchors and shared conventions**, each in its own language's idiom. Express is the reference implementation; Django and Gin mirror it. The serverless platforms keep the same conventions in the folders their platform dictates ([Serverless architecture](serverless-architecture.md)).

The contract is what makes a Praxis project predictable for an agent: whatever the stack, a feature lives in one module folder, routes never touch the database, only the composition root reads the environment, and every route is in the OpenAPI file. The rules are written into `praxis.architecture.json` and enforced by the stack's own tool and by `praxiflow doctor --architecture`.

## Layers

| Layer | Responsibility | May depend on |
| --- | --- | --- |
| **Composition root** | Builds the app: loads config, starts platform adapters in order, mounts HTTP and every module's routes, registers shutdown. The only place modules are wired together. | everything |
| **config** | Reads and validates the environment once, at startup, into a typed object. Fails fast with the key name. Production refuses unsafe defaults: signing keys under 32 characters, `*` CORS, debug mode, placeholder secrets. | nothing |
| **platform** | Adapters to the outside world: database, cache, queue, mailer, object storage, search, broker, telemetry, logger, locks, idempotency. Each registers `start` and `stop` with the lifecycle. No business logic. | config |
| **http** | App factory, middleware stack, error mapping, health endpoints, pagination. No business logic. | config, platform (for health checks only) |
| **modules/&lt;feature&gt;** | Feature slices. Each owns its transport (routes or handlers), service (business rules), repository (data access), schemas (validation, DTOs), errors, jobs and tests. | config, platform, http, and **only the public entry** of another module |
| **jobs runtime** | Worker and scheduler entry points that run tasks defined in modules. | config, platform, modules |
| **db** | Migrations and queries. | none |

## Dependency rules

1. `routes/handlers → service → repository`, never the reverse. Routes never touch the database.
2. A module imports another module **only through its public entry** (`index.ts`, `__init__.py` and `api.py`, the package's exported identifiers), never its repository or internals.
3. `platform`, `config` and `http` never import from `modules`. Route mounting belongs to the composition root on every stack (Express's `src/http/router.ts` is classified in the root layer).
4. Only the composition root reads `process.env` / `os.environ` / `os.Getenv`; everything else receives config.
5. Every route appears in `openapi/openapi.yaml` and every path there exists in the router; the generated contract test and `doctor --architecture` both fail on a mismatch.

Test files are exempt from the layer rules and the environment rule: a test may reach into another module for fixtures. A file belongs to the first layer whose globs match it, so layer order in the record is significant.

## Per stack

| Contract element | Express (TypeScript) | Django/DRF (Python) | Gin (Go) |
| --- | --- | --- | --- |
| Composition root | `src/server.ts` + `src/app.ts` (`createApp`), `src/http/router.ts` | `config/` (settings, `urls.py`, `asgi.py` lifespan, `runtime.py`, `gunicorn.py`) | `cmd/api/main.go`, `cmd/api/routes.go` |
| config | `src/config/index.ts` (zod) | `core/config.py` (`load_config()`) | `internal/config` (`Load(getenv)`) |
| platform | `src/platform/*.ts` | `core/platform/` | `internal/platform/<adapter>/` |
| lifecycle | `src/platform/lifecycle.ts` | `core/platform/lifecycle.py`, ASGI lifespan and Gunicorn hooks | `internal/platform/lifecycle` |
| http | `src/http/` (middleware, `errors.ts`, `health.ts`) | `core/http/` (middleware, DRF exception handler, health, pagination) | `internal/http` (package `httpx`) |
| modules | `src/modules/<f>/{index,routes,service,repository,schemas,errors,jobs}.ts` | `modules/<f>/` Django app: `views.py`, `urls.py`, `services.py`, `repositories.py`, `models.py`, `serializers.py`, `errors.py`, `tasks.py`, `tests/` | `internal/modules/<f>/{module,handler,service,repository,dto,errors,jobs}.go` |
| public entry | `modules/<f>/index.ts` | `modules/<f>/__init__.py` and `api.py` | the exported identifiers of `package <f>` |
| jobs runtime | `src/jobs/worker.ts`, `src/jobs/scheduler.ts` (BullMQ) | `config/celery.py` (Celery worker and beat) | `cmd/worker`, `cmd/scheduler` |
| db | `prisma/` (schema, migrations, `seed.ts`) | `modules/*/migrations/`, `core/migrations/` | `db/migrations/*.sql`, applied by `cmd/migrate` |
| enforcement | dependency-cruiser (`.dependency-cruiser.cjs`) and ESLint for rule 4 | import-linter (`[tool.importlinter]` in `pyproject.toml`) | go-arch-lint (`.go-arch-lint.yml`) |

Django's foundation packages live inside `core/` (`core.config`, `core.platform`, `core.http`) because top-level `platform` and `http` packages would shadow Python's standard library, which Django imports.

## Production baseline, every server stack

| Area | Requirement |
| --- | --- |
| Config | Typed and validated at startup; a missing or invalid value stops the process with the key name. Production refuses short or placeholder secrets, `*` CORS and debug mode. |
| Logging | Structured JSON (pino, a Python JSON formatter, slog). Every line carries the request ID; sensitive headers and fields are redacted. |
| Request ID | `X-Request-ID` is kept from trusted proxies (`TRUSTED_PROXIES`), otherwise generated; echoed in the response and the error envelope. |
| Errors | One error envelope; no stack traces in production responses. |
| Health | `GET /api/v1/health/live` (200 while the process runs), `/ready` (503 `{"status":"unavailable"}` when the database or a backing service is down), `/startup`. Registered before auth and every module middleware. |
| Shutdown | SIGTERM/SIGINT: mark not-ready, stop accepting, drain in-flight requests (`SHUTDOWN_DRAIN_TIMEOUT_MS`), stop workers, stop adapters in reverse order, exit 0. A second signal does not run it twice. On Kubernetes a 5-second preStop sleep (the kubelet's `sleep` action) comes before the signal, within a 45-second termination grace period. |
| Security headers | Helmet-equivalent defaults (HSTS in production, no sniffing, frame denial, a strict referrer policy). |
| CORS | An explicit allow-list from `CORS_ORIGIN`; empty means same-origin only. |
| Limits | A body size limit, header, request and keep-alive timeouts, a global rate limit and a stricter one under `/api/v1/auth`, all configurable (shared through Redis with redis-cache). |
| Idempotency | `Idempotency-Key` for POST and PATCH backed by PostgreSQL: replays carry `Idempotent-Replayed: true`; a reused key is 409 `idempotency_key_reused`, one in flight 409 `idempotency_request_in_progress`; 5xx responses are not stored. |
| Locks | A PostgreSQL advisory-lock helper for jobs and critical sections. |
| Database | Migrations in the repository, applied by a separate command or a one-shot `migrate` service, never at web start; pooled connections and a statement timeout. |
| API contract | `openapi/openapi.yaml` describes every route; the contract test fails on any mismatch; `praxiflow client` writes the frontend client from it. |
| Tests | Unit tests, integration tests against a real PostgreSQL, the contract test, health tests. |
| Container | Multi-stage Dockerfile, installs only from the lockfile, non-root numeric user, `HEALTHCHECK` on the live probe. |
| CI | Gitleaks; lint, type check and tests; a dependency audit (npm audit, pip-audit, govulncheck); SAST (Semgrep, bandit, gosec); Trivy on the image; Checkov with `.checkov.yaml`; a Syft SBOM; the architecture check; `praxiflow doctor` and `praxiflow verify --fast`. Actions pinned by SHA; Dependabot. |
| Local run | `docker compose up --wait` brings up the API, PostgreSQL and every selected service, published on `127.0.0.1` only. |

## Shared conventions

These are byte-identical across the three stacks; `cli/tests/generator/crossStackConformance.test.ts` generates each backend and asserts it.

- **Routes** live under `/api/v1`. Health is `/api/v1/health/{live,ready,startup}`, with no trailing slash, so probes, Compose, Kubernetes and the evaluation grader share the paths.
- **Health bodies:** live `{"status":"ok"}`; ready `{"status":"ready"}` or 503 `{"status":"unavailable"}`; startup `{"status":"ready"}` once started.
- **Error envelope:**

  ```json
  { "error": { "status": 422, "code": "validation_failed", "message": "Email is invalid.", "details": { "email": ["Enter a valid email."] }, "requestId": "01J…" } }
  ```

  `details` is omitted when empty on the server stacks; the serverless platforms always include it (`{}`).
- **Pagination:** cursor-based, `?limit=&cursor=`, response `{ "items": [...], "nextCursor": "…" | null }`.
- **Environment names:** `PORT` (with `HTTP_ADDRESS` accepted as an alias), `DATABASE_URL`, `REDIS_URL`, `CORS_ORIGIN`, `TRUSTED_PROXIES`, `JWT_SIGNING_KEY`, `JWT_TTL_SECONDS`, `SESSION_SECRET`, `RATE_LIMIT_*`, `AUTH_RATE_LIMIT_*`, `HTTP_*`, `IDEMPOTENCY_TTL_SECONDS`, `HEALTH_CHECK_TIMEOUT_MS`, `SHUTDOWN_*_TIMEOUT_MS`, `DATABASE_POOL_MAX`, `DATABASE_STATEMENT_TIMEOUT_MS`.
- **Anchors** (same names on every stack, comment syntax per language): `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:startup`, `@praxis:shutdown`, `@praxis:middleware`, `@praxis:routes`, `@praxis:dependencies`, `@praxis:dev-dependencies`, `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components`, and `@praxis:settings` on Django. A stack has no anchor where it has nothing to insert: no dependency anchors on Express (`package.json` takes no comments), `@praxis:dev-dependencies` on Django only, and no `openapi-*` anchors on Django (its `openapi.yaml` is generated). The architecture record lists them per file, and `doctor` fails when one is missing.

## Changing the contract in a project

The contract is not a cage. The rules come from the project's own `praxis.architecture.json`: change a layer's paths or a rule there, run `praxiflow sync` to rewrite the agent files and the enforcement config, and record why in a new decision record under `docs/decisions/`. Warnings and errors are explicit: a file outside every layer is a warning, a forbidden import is an error.

## Authoritative sources

- The stack descriptors the record is built from: [`cli/src/foundation/stacks.ts`](../cli/src/foundation/stacks.ts)
- The enforcement configs: [`cli/src/foundation/enforcement.ts`](../cli/src/foundation/enforcement.ts)
- The architecture checks: [`cli/src/foundation/checks.ts`](../cli/src/foundation/checks.ts)
- Cross-stack conformance: [`cli/tests/generator/crossStackConformance.test.ts`](../cli/tests/generator/crossStackConformance.test.ts)
- Stack pages: [Express](express-architecture.md), [Django/DRF](django-architecture.md), [Go/Gin](gin-architecture.md)
