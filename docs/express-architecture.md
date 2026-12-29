# Express backend architecture

Praxis generates Express as `server.express`: the reference implementation of the [backend layout contract](layout-contract.md). It is TypeScript only, always has PostgreSQL through Prisma, and ships the full production baseline from the first commit: typed configuration, structured logs, request IDs, an error envelope, health probes, rate limits, idempotent retries, advisory locks, graceful shutdown, a hardened image, Compose and CI with security scanners. `foundation.core` adds the architecture record and the agent files written from it.

Django and Gin follow the same contract ([Backend layout contract](layout-contract.md)). Express projects that Praxis 1.x wrote (with `src/lib/`) are not restructured in place; see [1.x projects](#1x-projects).

## Before you start

You need Node.js 24 and Docker (for PostgreSQL and `docker compose`). Praxis writes the architecture and its plumbing, not your product: the business rules, data model and screens are yours to write. The checks below report mistakes; nothing in the project blocks an edit or a command. Accounts, secrets and deployment are in [What is left for you](server-backends.md#what-is-left-for-you).

## Generated directory map

```text
src/
├── server.ts          composition root: the only file that reads the environment; anchors below
├── app.ts             createApp(deps): middleware order and the /api/v1 router, built without side effects
├── config/index.ts    loadConfig(): zod-validated, typed; production guards
├── platform/          lifecycle, logger (pino), database (Prisma + pg), locks, idempotency, cache (redis-cache),
│                      queue (background-jobs), scheduler (scheduled-jobs), mailer (email-tasks)
├── http/              middleware (request-id, access-log, security headers, CORS, body limit, rate limit,
│                      idempotency, auth when selected, error handler), errors, health, router
├── modules/<feature>/ index.ts, routes.ts, service.ts, repository.ts, schemas.ts, errors.ts, jobs.ts, tests
└── jobs/              worker.ts and scheduler.ts: the worker's and the scheduler's composition roots
prisma/                schema.prisma, migrations/, seed.ts (seed-data)
openapi/openapi.yaml   the API contract
test/                  unit, health, contract and integration tests; test/support/env.ts
Dockerfile             multi-stage; distroless runtime; a `migrate` target
docker-compose.yml     PostgreSQL, the one-shot migrate service, the API (repository root in a workspace)
.dependency-cruiser.cjs  written from praxis.architecture.json
.github/workflows/     ci.yml (backend.yml beside the workspace's ci.yml in a full-stack project)
```

In a full-stack project the backend is `backend/`, Compose and the CI files sit at the repository root, and the image builds from the root (where the workspace's lockfile and install policy live) with `backend/Dockerfile`.

## Runtime entry points

`src/server.ts` is the composition root: it reads `.env` when present, calls `loadConfig(process.env)`, builds the logger, registers each platform adapter with `platform/lifecycle.ts`, builds the app with `createApp` and listens. `node dist/server.js healthcheck` is the container's `HEALTHCHECK` (it probes the live endpoint and exits 0 or 1). `START_SERVER=false` lets tests import the files without starting anything; `src/app.ts` builds the same app with test doubles.

With the jobs capabilities, `src/jobs/worker.ts` (`npm run worker`, `node dist/jobs/worker.js` in the image) and `src/jobs/scheduler.ts` (`npm run scheduler`) are the composition roots of their own processes, built the same way: `.env`, `loadConfig`, the logger, the adapters in a lifecycle, then the BullMQ worker or the schedules; on SIGTERM they stop taking work, wait for the running jobs (`JOBS_SHUTDOWN_TIMEOUT_MS`), close the adapters and exit 0. `node dist/jobs/worker.js healthcheck` (and `scheduler.js healthcheck`) exits 0 while the process's heartbeat file is fresh: the Compose health check. They are the only files besides `src/server.ts` and `src/config/**` that read the environment, and `prisma/seed.ts` with seed-data; the record's `envAccess` lists each, and ESLint allows them.

## Startup, readiness, and shutdown

Adapters start in registration order before the port opens (a failure stops what started and exits 1) and stop in reverse after the last request drained. `/api/v1/health/ready` answers 503 before startup finishes, while shutting down and whenever a registered check (the database; Redis with `redis-cache`) fails; `/startup` answers 200 once the port is open. SIGTERM and SIGINT run one memoised shutdown: mark not-ready, close the server and drain (`SHUTDOWN_DRAIN_TIMEOUT_MS`), stop workers, stop adapters (each within `SHUTDOWN_TASK_TIMEOUT_MS`), exit 0 (1 when a step failed). A second signal does not run it again. On Kubernetes the API container's preStop hook (the kubelet's `sleep` action, 5 seconds; the distroless image has no `sleep` binary) runs before the signal, while the endpoints drop the pod, inside the Deployment's 45-second termination grace period.

## Dependency wiring

There is no runtime plugin loader: the generated source imports the selected integrations directly. Modules plug in at the standard anchors: `// @praxis:imports`, `config`, `platform`, `middleware`, `shutdown`, `startup` in `src/server.ts`; `imports` and `routes` in `src/http/router.ts`; `imports`, `platform` and `jobs` in `src/jobs/worker.ts` and `imports`, `platform` and `schedules` in `src/jobs/scheduler.ts` (the job generator's anchors); `imports` and `seed` in `prisma/seed.ts`; `config` (variables), `config-shape` (the `AppConfig` field) and `config-values` (its value) in `src/config/index.ts`; `config` in `test/support/env.ts` (the test value of a required variable); `models` in `prisma/schema.prisma`; the three `openapi-*` anchors; and `services`, `api-environment` and `api-dependencies` in `docker-compose.yml`, the same names the Django and Gin Compose files use.

## Request lifecycle

`src/app.ts` fixes the order: health probes first (so they never depend on auth, rate limits or a module), then request ID, access log, security headers, CORS, the global rate limit and the stricter one on `/api/v1/auth`, the JSON body limit, the auth provider's `identify` step (when auth is selected: it records the principal of valid credentials and never refuses a request), `Idempotency-Key` (keys scoped to `principal:<id>`, `anonymous` without credentials, and nothing recorded for refused credentials), capability middleware, the `/api/v1` router, 404 and the error envelope.

- **Routes** live under `/api/v1`; paths are strict (no trailing slash, case-sensitive).
- **Health:** `GET /api/v1/health/live` (200 `{"status":"ok"}`), `/ready` (200 `{"status":"ready"}`, 503 `{"status":"unavailable"}` when the database or another registered check fails, before startup and while shutting down), `/startup`.
- **Errors:** `{ "error": { "status", "code", "message", "details"?, "requestId" } }`; no stack in any response.
- **OpenAPI:** `openapi/openapi.yaml` describes every route. `test/contract/openapi.test.ts` walks Express's router and fails when the two disagree. Modules add their operations at the anchors, so `praxiflow add` keeps it in step. A full-stack workspace's `api:client` script runs `praxiflow client` into the frontend.

## Capability integration

| Module (folder) | What it adds |
| --- | --- |
| `auth.jwt` (`auth.self-hosted`) | `src/modules/auth` (register, login, refresh, revoke, me; bcrypt; users repository and the refresh-token revocation list), `src/http/middleware/auth.ts` (HS256 access and refresh tokens signed with `JWT_SIGNING_KEY`, each with a `jti` and a `token_type`; `identify`, `requireAuth`, `principalOf`), the `users` and `revoked_tokens` migrations, `POST /api/v1/auth/register`, `POST /api/v1/auth/login` (both `{ user, token, refresh }`), `POST /api/v1/auth/token/refresh` (a refresh token works once: `{ access, refresh }`), `POST /api/v1/auth/token/revoke` (204), `GET /api/v1/me`. Access tokens last `JWT_TTL_SECONDS` (900), refresh tokens `JWT_REFRESH_TTL_SECONDS` (604800); rotation and revocation follow the Gin stack |
| `auth.clerk` | `src/http/middleware/auth.ts` (Clerk's middleware with the keys from config; a malformed token is a 401), `src/modules/auth` with `GET /api/v1/me`; the frontend provider and pages; on Next.js, Clerk Core 3 (`@clerk/nextjs` 7) with `proxy.ts` running `clerkMiddleware()` and a `/protected` page that renders `<Show when="signed-in">` |
| `auth.supabase` | `src/http/middleware/auth.ts` (access tokens checked with Supabase), `src/modules/auth` with `GET /api/v1/me`; the frontend client as before |
| `capability.redis-cache` (`cache.redis`) | `src/platform/cache.ts` (one client in the lifecycle, a readiness check, `get`/`set`/`delete`), the Redis store behind both rate limits, the Compose and CI services, `REDIS_URL` |
| `capability.background-jobs` (`pro.capability.background-jobs`) | BullMQ on Redis: `src/platform/queue.ts` (the producer in the API's lifecycle with a `queue` readiness check, `deps.queue.enqueue(name, payload, { jobId })`, `PermanentJobError`, `inspect`), `src/jobs/worker.ts` with `JOBS` (`"<module>.<job>"`), the example module `src/modules/example` (`jobs.ts`, `schemas.ts`), the Compose `worker` service and the Kubernetes `worker` Deployment, `JOBS_*` |
| `capability.scheduled-jobs` (`pro.capability.scheduled-jobs`) | `src/platform/scheduler.ts`: BullMQ job schedulers on the `<JOBS_QUEUE>-schedules` queue (stale ones removed), each tick run under the advisory lock `schedule:<name>`; `src/jobs/scheduler.ts` with `SCHEDULES` (a cron expression in UTC or `everyMs`), `example.tick` every five minutes, the Compose `scheduler` service and the Kubernetes Deployment, `SCHEDULER_LOCK_TIMEOUT_MS` |
| `capability.email-tasks` (`pro.capability.email-tasks`) | `src/platform/mailer.ts` (Nodemailer; the worker refuses to start without `SMTP_HOST` and `EMAIL_FROM`, verifies the server, and refuses credentials without TLS in production), `src/modules/notifications` (`queueEmail(deps.queue, message, { jobId })` and the `notifications.sendEmail` job), Mailpit in Compose and CI, `SMTP_*`, `EMAIL_FROM` |
| `capability.object-storage` (`pro.capability.object-storage`) | `src/config/storage.ts`, `src/platform/storage.ts` (`@aws-sdk/client-s3`; path-style with `S3_ENDPOINT`; SigV4 presigned GET/PUT; `HeadBucket` at startup and in readiness), Versity Gateway in Compose and CI, `S3_*` |
| `capability.search` (`pro.capability.search`) | `src/config/search.ts`, `src/platform/search.ts` (the official Elasticsearch client; ping at startup and in readiness), Elasticsearch in Compose and CI, `ELASTICSEARCH_*` |
| `capability.realtime` (`pro.capability.realtime`) | `src/config/realtime.ts`, `src/platform/realtime.ts` (Redis pub/sub on `room.<room>`), `src/http/realtime.ts` (`ws` on `GET /ws/v1/rooms/{room}` beside `/api/v1`, as on Go; the origin allow-list `WEBSOCKET_ORIGINS`; a 426 route for plain GETs in OpenAPI); sockets close before the HTTP drain |
| `capability.kafka` (`pro.capability.kafka`) | `src/config/kafka.ts`, `src/platform/events.ts` (`@platformatic/kafka`; keyed JSON events; consumers commit after their handler; topic metadata at startup and in readiness), Redpanda and `kafka-init` in Compose, Redpanda in CI, `KAFKA_*`; `dev` and the shutdown test use `tsx/esm` |
| `capability.feature-flags` (`pro.capability.feature-flags`) | `src/config/flags.ts` (`FEATURE_FLAGS` in the Go format), `src/platform/flags.ts` (OpenFeature with an in-memory provider; `enabled(key, fallback, subject)`) |
| `capability.seed-data` (`pro.capability.seed-data`) | `prisma/seed.ts` (idempotent: inserts what is missing, updates only what differs; with JWT auth an admin account from `SEED_ADMIN_*`, never reset), `loadSeedConfig`, the `service_metadata` table, `npm run seed`, `tsconfig.seed.json` (the image ships `dist/seed/prisma/seed.js`), the Compose `seed` tool service and the suspended Kubernetes `seed` Job |
| `capability.sentry` (`pro.capability.sentry`) | `src/platform/sentry.ts` (`@sentry/node`, started and flushed by the lifecycle; no cookies, bodies, query strings or credential headers, `scrubEvent` as `beforeSend`), `src/http/middleware/error-reporting.ts` before the error handler (5xx only, tagged with the request ID), `SENTRY_DSN` (production refuses `http://`), `SENTRY_ENVIRONMENT` |
| `capability.prometheus` (`pro.capability.prometheus`) | `src/platform/metrics.ts` (one registry; Node.js process metrics started by the lifecycle), `src/http/middleware/metrics.ts` registered before the health probes: `http_requests_total` and `http_request_duration_seconds` by the full route template (captured when the route matches, so errors carry it too), and `GET /metrics` (in the OpenAPI file, outside `/api/v1`); Prometheus in Compose (`ops/prometheus`) and Kubernetes |
| `capability.opentelemetry` (`pro.capability.opentelemetry`) | `src/instrumentation.ts`, loaded with `--import` before `src/server.ts` (start and dev scripts, the image's `CMD`), starts the SDK with auto-instrumentation (http, Express route handlers, pg) and the module hooks; `src/platform/telemetry.ts` registers it first with the lifecycle so it flushes last; the shared collector config (`ops/otel-collector.yml`); `OTEL_EXPORTER_OTLP_ENDPOINT` (required in production), `OTEL_SERVICE_NAME`, `OTEL_LOG_LEVEL`. The record adds `src/instrumentation.ts` to the root layer and `envAccess` |
| `capability.elk` (`pro.capability.elk`) | Filebeat, Logstash, Elasticsearch and Kibana in Compose (`ops/elk`) and a log forwarder in Kubernetes, reading the API's one-JSON-object-per-line logs; a test of that line format |
| `capability.compliance-audit` (`pro.capability.compliance-audit`) | `src/http/middleware/audit.ts` (one event per POST, PUT, PATCH, DELETE, with outcome, actor and request ID; registered in `src/app.ts` right after the request ID, before anything that can refuse a request), `src/platform/audit.ts` (the `audit_events` table and its retention purger), the migration with an `UPDATE`-refusing trigger, `ops/compliance`, `AUDIT_RETENTION_DAYS` (at least 90 in production) |
| `capability.nginx` (`pro.capability.nginx`, stack `express`) | `ops/nginx.conf` beside `docker-compose.yml` (upstream `api:4000`, `/nginx-health`, `/metrics` refused, 1 MiB body limit in step with `HTTP_BODY_LIMIT_BYTES`, security headers set once, JSON access log carrying the `X-Request-ID` it keeps or starts), `src/config/proxy.ts` (`assertProxyTrusted`: production refuses to start without `TRUSTED_PROXIES`), called at the config anchor in `src/server.ts`; Compose sets `TRUSTED_PROXIES: uniquelocal` for the API. The nginx Compose service and `k8s/base/nginx.yaml` are the shared ones (`infra.compose`, `infra.kubernetes`). `test/unit/nginx.test.ts` |
| `capability.load-testing` (`pro.capability.load-testing`) | `ops/load/k6.js` (a `SCENARIO` of routes, thresholds on failures, p95 and checks), the `load-test` Compose tool service (k6, profile `tools`), `npm run load:smoke`, the suspended `k8s/tools/load-test-job.yaml` with Kubernetes; `test/unit/load-test.test.ts` fails when a step calls a route `openapi/openapi.yaml` does not describe |
| `capability.synthetic-monitoring` (`pro.capability.synthetic-monitoring`) | the `blackbox-http` job in `ops/prometheus/prometheus.yml` checking `http://api:4000/api/v1/health/live` through the shared `blackbox-exporter` service and `ops/blackbox.yml`; `test/unit/synthetic-monitoring.test.ts`. It implies prometheus |
| autoscaling, high-availability, cloud-secrets, edge-protection, database-resilience, disaster-recovery | Nothing of their own: the HPA, PodDisruptionBudget and topology spread, ExternalSecret, WAF, database HA and backups, and backup replication come from the language-neutral `infra.kubernetes` and `infra.terraform.*` templates. Without redis-cache, `k8s/README.md` notes that each API pod counts rate limits on its own |
| `foundation.core` | `praxis.architecture.json`, `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes in `src/modules`, `src/platform`, `src/http`, `docs/decisions/0001-architecture.md` and `template.md`, `.dependency-cruiser.cjs`, the `lint:architecture` script |

Auth routes register under `/api/v1/auth` (the stricter `AUTH_RATE_LIMIT_*` limit) except `/api/v1/me`, which a frontend calls often. Every provider answers a missing or forged token with 401 `unauthorized` in the envelope. Capability settings are typed: a capability adds its variables to the schema, its field to `AppConfig` and the value to `loadConfig`, and its test value to `test/support/env.ts`.

PostgreSQL is part of `server.express` (`database.postgres` composes nothing extra). The 1.x template folders `backend.express`, `database.postgres`, `database.mongo` and `cache.memcached` were removed: `doctor`, `diff` and `add` always compose today's templates, and the 1.x IDs stay readable as aliases.

## Database and migrations

`prisma/schema.prisma` is the data contract (Prisma 7 with `prisma.config.ts` and the `pg` driver adapter; the client is generated into `src/generated/`). Migrations are committed and applied by their own command, never at API start: `npm run migrate` (`prisma migrate deploy`), the image's `migrate` target, the Compose `migrate` service, Railway's `preDeploy` and Render's `preDeployCommand`. The pool has a size, a connect timeout and a statement timeout. CI checks that the migrations match the schema.

## Infrastructure relationship

`docker compose up --build --wait` starts PostgreSQL, runs the `migrate` service once, then starts the API from the production image and returns when its health check passes. Every port is published on `127.0.0.1`. With `redis-cache`, Redis joins and the API waits for it; object-storage, search and kafka add Versity Gateway, Elasticsearch and Redpanda (with the one-shot `kafka-init` topic job) the same way. With `background-jobs` and `scheduled-jobs`, the `worker` and `scheduler` services run the same image (`entrypoint` `node dist/jobs/worker.js` or `scheduler.js`), read the same `.env`, run with `NODE_ENV=production` like the API, and have a heartbeat health check; with `email-tasks`, Mailpit joins (SMTP on 1025, its UI on 8025) and the worker sends to it. `docker compose run --rm seed` runs the compiled seed. With the Docker deploy target in a full-stack project, the frontend image joins too and receives its public build-time variables (`NEXT_PUBLIC_*`, `VITE_*`, `PUBLIC_*` from its `.env.example`) as build args.

| Target | Backend |
| --- | --- |
| Docker | The image (`Dockerfile`: lockfile-only install, distroless runtime, non-root user 65532, `HEALTHCHECK` on the live probe) and its `migrate` target |
| Railway | `.railway/railway.ts`: managed PostgreSQL, `preDeploy` runs `migrate`, health check `/api/v1/health/ready`; with a capability that resolves `redis-cache`, managed Redis (`redis()`) wired to `REDIS_URL`; with `background-jobs` a `worker` service and with `scheduled-jobs` a `scheduler` service (the API's build, their own start command, every other variable referenced from the backend as `backend.env.<KEY>`) |
| Render | `render.yaml`: managed PostgreSQL, `preDeployCommand` runs `migrate`, `healthCheckPath: /api/v1/health/ready`, `NODE_ENV=production` in the start command only; with Redis a Key Value instance (`maxmemoryPolicy: noeviction`) wired to `REDIS_URL`, and the worker and scheduler as `type: worker` services whose variables come from the backend (`fromService` with `envVarKey`) |

Kafka, Elasticsearch, S3-compatible storage and SMTP are not provisioned by either platform; the files name them beside their variables, which point at managed services.

Vercel and Netlify deploy the frontend only and are unchanged.

## Checks

The project's own CI runs Gitleaks (gitleaks-action v3), the format check (`format:check`: Prettier 3.10.3 with `.prettierrc.json`, over the TypeScript and JavaScript `.prettierignore` leaves in), lint (including the rule that only `src/server.ts` reads `process.env`), the type check, the architecture check (`lint:architecture`, dependency-cruiser from the record), unit, health and contract tests, migrations and the drift check, integration tests against PostgreSQL (and Redis with `redis-cache` and the jobs capabilities, Mailpit with `email-tasks`), the build, the production dependency audit, Semgrep, Trivy, Checkov, a Syft SBOM, `npx praxiflow@<version> doctor` and `npx praxiflow@<version> verify --fast`, with actions pinned to commit SHAs. Full-stack projects run the same verify step in `.github/workflows/backend.yml`, from the repository root.

### praxiflow verify on Express

`praxiflow verify` (and the MCP tool `verify`, which returns the same `{ ok, steps }` document) runs, in order:

| Phase | Steps |
|---|---|
| static | dependencies installed, `praxis.architecture.json` readable, format (`format:check`; each file Prettier would change is a finding, fixed with `npm run format`), `lint`, `typecheck`, `lint:architecture` (dependency-cruiser; each forbidden import becomes a finding with the import's line and the rule's own fix), the OpenAPI document, the contract test (`vitest run test/contract`), `doctor`, `doctor --architecture`; in a full-stack project also the frontend's lint and type check |
| tests | unit tests, and the frontend's in a full-stack project; then the integration tests' services from the Compose file, in a Compose project of its own (`praxis-verify-<name>-tests`) on free loopback ports: `postgres`, and the services the record's capabilities need (`redis` for redis-cache and everything that implies it, the Kafka broker and its `kafka-init` job, `elasticsearch`, the `object-storage` gateway, `mailpit`); `migrate` against PostgreSQL, `test:integration` with `DATABASE_URL` and the variables the generated CI sets (`REDIS_URL`, `KAFKA_BROKERS`, `ELASTICSEARCH_URL`, `S3_*`, `SMTP_*`, `MAILPIT_URL`), and everything removed. The broker advertises its external listener on the host port verify chose. A capability whose service the Compose file lacks fails the step |
| runtime (not with `--fast`) | `docker compose up --build --wait` as `praxis-verify-<name>`, then `docker compose run --rm migrate`, the `seed` script when the project has one, the three health endpoints, the capability specs of the recorded capabilities (`cli/scripts/runtime/capabilities/specs`: jwt-auth registers and logs in, uses the token on `/api/v1/me`, and checks that no token, a malformed token, the real token with its signature replaced, a refresh token used as an access token and a wrong password are refused, that a refresh token rotates the pair once and is refused the second time, and that a revoked one is refused; redis-cache stops Redis with `docker compose stop` and expects readiness to answer 503, then recover; probes only the runtime harness runs are notes), and `down --volumes --remove-orphans --rmi local` |

Verify never edits the project's Compose file: it reads `docker compose config --format json` and adds an override file of its own, outside the project, that moves every published port to a free loopback port (`ports: !override`) and gives each secret-named variable (`*_SECRET`, `*_SECRET_KEY`, `*_SIGNING_KEY`, `*_PRIVATE_KEY`) that `.env.example` leaves empty and the person's `.env` does not set a random throwaway value. The integration tests use the person's own database only through `PRAXIS_VERIFY_DATABASE_URL`, or in CI (`CI=true`) the job's `DATABASE_URL`; a local `DATABASE_URL` is never used, because the tests write to it. Docker is required unless both of those apply (a database URL and `--fast`); a missing `docker`, or one whose daemon does not answer, stops verify before any step with exit code 3.

`praxiflow doctor --architecture` checks the code against the record: environment reads outside `src/config/**`, `src/server.ts` and the entry points the record's `envAccess` adds (`src/jobs/worker.ts`, `src/jobs/scheduler.ts`, `prisma/seed.ts`), modules without `index.ts` or a test, modules not listed in the record (warning), missing anchors, source files outside every layer (warning), and the routes against `openapi/openapi.yaml` in both directions. The route reader is static: it reads `router.<method>("<path>", ...)` calls (a string, a constant, or `OBJECT.key` of an object literal in the same file) in `src/http/` and in each module that `src/http/router.ts` imports from its `index.ts` and mounts with `router.use(["/prefix",] createXRouter(...))`, under the API prefix `src/app.ts` mounts. A module with routes that the router does not mount is reported as `module-not-mounted`. Routes registered any other way are covered by the project's own contract test, which verify also runs.

## Extension points

New features go in `src/modules/<feature>/` (routes → service → repository, a public `index.ts`, schemas, errors and a test) and are mounted at the `routes` anchor of `src/http/router.ts`, with their operations in `openapi/openapi.yaml` in the same change. `praxiflow add resource|endpoint|job|migration` writes them that way ([feature generators](extending-generated-projects.md#feature-generators-add-resource-endpoint-job-and-migration), `cli/src/generators/`). Adapters go in `src/platform/` with `start` and `stop`, registered in `src/server.ts`. A new setting goes through `src/config/index.ts` (variable, `AppConfig` field, value) and, when required, a test value in `test/support/env.ts`. The generated `.dependency-cruiser.cjs`, the ESLint rule on `process.env` and the contract test keep these rules. When extending Praxis templates, preserve the anchors, contribute packages and environment through manifests, and keep startup rollback-safe and cleanup idempotent.

## 1.x projects

`doctor` reads 1.x Express records through the aliases and still checks the known defects of the modules the project was written with (F1 for `database.postgres`). When the backend has the 1.x layout (`src/lib/`), it says so once (`express-layout-1x`) and `doctor --fix` applies the known fixes only: it adds no `server.express` files to that layout. To move to 2.0, run `praxiflow upgrade`, which lists each file of the project with where it goes in the 2.0 layout (`src/lib/env.ts` to `src/config/index.ts`, `src/routes/<name>.ts` to `src/modules/<name>/routes.ts`, ...), then `praxiflow upgrade --out <dir>` to generate the 2.0 project from the same configuration into a new folder, and move the code across ([Migration from 1.x](migration-from-1x.md)).

## Authoritative sources and tests

- Base: [`cli/templates/server.express/`](../cli/templates/server.express/)
- Modules: [`auth.self-hosted/`](../cli/templates/auth.self-hosted/), [`auth.clerk/`](../cli/templates/auth.clerk/), [`auth.supabase/`](../cli/templates/auth.supabase/), [`cache.redis/`](../cli/templates/cache.redis/), the Express overlays in [`pro.capability.background-jobs/`](../cli/templates/pro.capability.background-jobs/), [`pro.capability.scheduled-jobs/`](../cli/templates/pro.capability.scheduled-jobs/), [`pro.capability.email-tasks/`](../cli/templates/pro.capability.email-tasks/) and [`pro.capability.seed-data/`](../cli/templates/pro.capability.seed-data/), [`foundation.core/`](../cli/templates/foundation.core/), [`cli/src/generator/foundation.ts`](../cli/src/generator/foundation.ts)
- Layout and Compose: [`cli/tests/generator/serverExpressTemplate.test.ts`](../cli/tests/generator/serverExpressTemplate.test.ts)
- API contract: [`cli/tests/generator/expressOpenapi.test.ts`](../cli/tests/generator/expressOpenapi.test.ts)
- Lifecycle: [`cli/tests/generator/lifecycle.test.ts`](../cli/tests/generator/lifecycle.test.ts)
- Composition matrix and deployment: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts), [`cli/tests/generator/deployment.test.ts`](../cli/tests/generator/deployment.test.ts)
- Agent files: [`cli/tests/agentDocs/agentDocs.test.ts`](../cli/tests/agentDocs/agentDocs.test.ts)
- Verify and doctor --architecture: [`cli/src/verify/`](../cli/src/verify/), [`cli/src/lifecycle/architecture.ts`](../cli/src/lifecycle/architecture.ts), [`cli/tests/verify/`](../cli/tests/verify/) (`e2e.test.ts` runs the whole pipeline against Docker with `PRAXIS_VERIFY_E2E=1`), [`cli/tests/lifecycle/architecture.test.ts`](../cli/tests/lifecycle/architecture.test.ts)
