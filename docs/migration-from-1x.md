# Migration from Praxis 1.x

Praxis 2.0 is a major release. It merges the two 1.x products, **Praxis Flow** (frontends, Express, full-stack) and **Praxis Pro** (the Django and Go production backends, `--type pro`), into one product, Praxis, with one CLI that is still `praxiflow`. Production readiness is no longer a project type: every backend gets the full baseline. This page lists what normalises automatically, what changed, and how to move a 1.x project.

The short version:

- **Configurations and flags keep working.** Versions 1, 2 and 3 of `praxis.config.json` are read and normalised to version 4; the 1.x flags are accepted with a one-line deprecation notice.
- **Generated projects are not restructured in place.** The layout of every server backend changed. `doctor`, `diff` and `add` still work on a 1.x project. To move to the 2.0 layout, `praxiflow upgrade` lists each of your files with where it goes, `praxiflow upgrade --out <dir>` generates a 2.0 project from the same configuration into a new folder, and you move your code across.

## What normalises automatically

When Praxis reads a 1.x configuration (`praxiflow --config`, `doctor`, `diff`, `add`, a team preset), it converts the whole record to version 4 in memory. Nothing is written back until Praxis writes the record again, and then it writes version 4.

| 1.x (schema versions 1 to 3) | 2.0 (schema version 4) |
| --- | --- |
| `projectType: "fullstack" \| "frontend" \| "backend"` | `shape` with the same value; `backend.architecture: "server"`, `stack: "express"` |
| `projectType: "pro-backend"` (Praxis Pro) | `shape: "backend"`, `architecture: "server"`, `stack` from `pro.stack` (`python-django` → `django`, `go-gin` → `gin`) |
| `backend.auth: "self-hosted"` | `auth.provider: "jwt"` |
| `backend.auth: "clerk" \| "supabase" \| "none"` | `auth.provider` with the same value |
| `pro.requestedCapabilities` with `jwt-auth` / `social-auth` / `fine-grained-auth` | `auth.provider: "jwt"` / `auth.social: true` / `auth.fineGrained: true` |
| `pro` `kubernetes` / `terraform` and `cloud` | `infrastructure.kubernetes` / `infrastructure.terraform` |
| `backend.cache: "redis"` | `capabilities.requested` gains `redis-cache` |
| `backend.cache: "memcached"` | `redis-cache`, with a notice (Memcached is no longer offered) |
| `backend.database: "mongo"` | `database: "postgres"`, with a notice that names Convex as the document-style option |
| `backend.database: "none"` | `database: "postgres"`, with a notice (every server backend has PostgreSQL) |
| `language: "javascript"` with a backend | the backend is generated in TypeScript, with a notice; a JavaScript frontend stays JavaScript |
| `deployment` | split by target: Vercel and Netlify to `frontend.deployment`, Railway and Render to `backend.deployment`, Docker to every side the project has |

`praxisVersion` keeps the version that wrote the project, so `doctor` still checks the known defects of that version. When `praxiflow add` rewrites a 1.x record as version 4, `$schema` points at the running version's schema, because older schemas cannot describe version 4.

## Flags

| 1.x flag | 2.0 flag |
| --- | --- |
| `--type pro` | `--type backend --architecture server --stack django\|gin` |
| `--stack python-django` / `--stack go-gin` | `--stack django` / `--stack gin` |
| `--auth self-hosted` | `--auth jwt` |
| `--backend express` | `--stack express` |
| `--cache redis` | `--capabilities redis-cache` |
| `--capabilities jwt-auth,social-auth,fine-grained-auth` | still accepted; the new form is `--auth jwt --auth-options social,fine-grained` |
| `--capabilities kubernetes,terraform` | still accepted; the new form is `--infrastructure kubernetes\|terraform --cloud aws\|azure\|gcp` |

Each deprecated flag prints one line naming its replacement. New in 2.0: `--architecture server|serverless`, `--platform convex|supabase`, `--auth platform`, `--auth-options`, `--infrastructure` and `--environments dev,prod,preview`.

`--type pro` without `--capabilities` keeps the 1.x defaults (Django, the recommended capabilities, no JWT). The 2.0 defaults are Express with JWT; Django and Gin get JWT plus the recommended capabilities.

## What changed in generated projects

### Every server backend

- **Layout.** Express, Django and Gin follow the [backend layout contract](layout-contract.md): a composition root, `config`, `platform`, `http`, `modules/<feature>`, `jobs`, `db`. Routes live under `/api/v1`; health is `/api/v1/health/{live,ready,startup}` with no trailing slash.
- **Error envelope.** `{"error": {"status", "code", "message", "details"?, "requestId"}}` on every stack (Django returned `{"error": {"status", "details"}}`).
- **Migrations** never run at web start: a one-shot `migrate` service in Compose, an init container in Kubernetes, the pre-deploy command on Railway and Render.
- **The architecture record and agent files.** `praxis.architecture.json`, `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes and `docs/decisions/0001-architecture.md` are written from the record and kept current by `praxiflow sync` ([Agent foundation](agent-foundation.md)).

### Express

- TypeScript only; `src/lib/` became `src/config/` and `src/platform/`.
- Health moved from `/health` to `/api/v1/health/live`, `/ready` and `/startup`; Clerk and Supabase Auth protect `GET /api/v1/me` (was `/api/protected`).
- `JWT_SECRET` is now `JWT_SIGNING_KEY`; tokens last `JWT_TTL_SECONDS` (900) with refresh tokens (`JWT_REFRESH_TTL_SECONDS`), rotation and revocation; register and login return `{ user, token, refresh }`.
- `CACHE_URL` is now `REDIS_URL`; the `/api/cache` demo route is gone.
- Every Express project has `docker-compose.yml`; the backend image is the project's own `Dockerfile` (was `Dockerfile.backend`).
- The architecture script is `lint:architecture` (was `arch`).
- Express gains all 29 capabilities: background jobs, email and the rest were Django and Go only in 1.x.

### Django (was `pro.core` + `pro.django`)

- Generated by `server.django`: `config/` is the composition root, `core/config.py`, `core/platform/`, `core/http/`, and feature apps under `modules/<feature>/`.
- `DATABASE_URL` replaces `DATABASE_HOST`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` and `DATABASE_PORT`; `CORS_ORIGIN` replaces `CORS_ALLOWED_ORIGINS`; `DATABASE_POOL_MAX` replaces `DATABASE_POOL_MAX_SIZE`; `PORT` (or `HTTP_ADDRESS`) sets the listener.
- Routes have no trailing slash (`POST /api/v1/auth/token`, `/api/v1/auth/token/refresh`, `/api/v1/auth/token/revoke`); jwt-auth adds `GET /api/v1/me`. `/admin/`, `/api/schema/` and `/api/docs/` are gone; the schema is committed in `openapi/openapi.yaml`.
- Cursor pagination replaces `PageNumberPagination`; the global and auth rate limits replace DRF's throttles; `Idempotency-Key` is finished and backed by PostgreSQL.

### Gin (was `pro.core` + `pro.gin`)

- Generated by `server.gin`: `cmd/api/main.go` and `cmd/api/routes.go`, `internal/config`, `internal/platform/<adapter>`, `internal/http` (package `httpx`, was `internal/httpserver`), `internal/modules/<feature>`.
- Migrations are SQL files in `db/migrations`, embedded in the image and applied by `cmd/migrate`; the `migrate/migrate` image, the migrations ConfigMap and `sqlc.yaml` are gone.
- Authentication follows Express's contract (register, login, `token/refresh`, `token/revoke`, `me`); social sign-in uses `golang.org/x/oauth2` with PKCE instead of goth; roles are Casbin over a `user_roles` table.

### Removed

- MongoDB (every server backend uses PostgreSQL; Convex is the document-style option) and Memcached (use redis-cache).
- JavaScript server backends.
- The separate production-backend path in the builder, the cache question and the single deployment list.

## Moving a 1.x project

1. **Keep using it as it is.** `praxiflow doctor` works through the 1.x module aliases and still applies the known fixes for the modules the project was written with (`doctor --fix`). On an Express project with the 1.x layout (`src/lib/`) it warns once (`express-layout-1x`), on a 1.x Gin project (`internal/httpserver`) `gin-layout-1x`; `doctor --fix` then applies known fixes only and adds no 2.0 files.
2. **See what moves.** Inside the 1.x project, `praxiflow upgrade` (or `upgrade --json`) recognises the 1.x server layout (Express `src/lib/`, Gin `internal/httpserver/`, Django helpers at the top of `core/`), explains what changed and lists your files under `moves`, each with where it belongs in the 2.0 layout (`src/lib/env.ts` to `src/config/index.ts`, `src/routes/orders.ts` to `src/modules/orders/routes.ts`, `internal/httpserver/` to `internal/http/`, a Django app to `modules/<app>/`, ...). Files still exactly as Praxis 1.x wrote them (by their fingerprints) are left out, because the 2.0 project brings its own version; without valid fingerprints every file that differs from the 2.0 foundation is listed, with origin `unknown`. It changes nothing and exits 0.
3. **Generate the 2.0 version beside it.**

   ```bash
   praxiflow upgrade --dry-run --out ../my-app-2   # the plan; writes nothing
   praxiflow upgrade --out ../my-app-2
   ```

   Praxis normalises the configuration as in the table above, writes a complete 2.0 project into the new folder, without installing dependencies or running `git init`, and leaves the 1.x project untouched. A folder that already exists stops it with exit code 4, and `upgrade --out` on a project that already has the 2.0 layout exits 2 (it upgrades in place instead). The report's next steps say what to run in the new folder. `praxiflow --config praxis.config.json --out ../my-app-2` regenerates from the same configuration too, and installs and runs `git init`, but does not list the moves.
4. **Move your code into the 2.0 layout.** For each feature, run `praxiflow add resource <name> --fields …` in the new project to get the module, model, migration, OpenAPI entries and tests in the right places, then move your business rules into the generated `service` and your queries into the `repository`. `praxiflow explain <path>` tells you where a file belongs; `praxiflow verify` tells you what still breaks a rule.
5. **Carry over your data.** Rename the environment variables listed above, and write the migrations that bring your 1.x schema to the 2.0 one with `praxiflow add migration <name>`. A MongoDB project needs a data migration to PostgreSQL, or a move to Convex.
6. **Commit the new record.** The 2.0 project's `praxis.config.json` (version 4), `praxis.architecture.json` and fingerprints replace the 1.x ones, and its CI runs `doctor` (and, for a server backend, `verify --fast`) with the exact Praxis version that wrote it. A frontend-only project has no `praxis.architecture.json`.

## Authoritative sources

- Normalisation: [`cli/src/config/normalize.ts`](../cli/src/config/normalize.ts) (the table above, with the notices)
- Deprecated flags and values: [`cli/src/cli/catalog.ts`](../cli/src/cli/catalog.ts), [`cli/src/cli/command.ts`](../cli/src/cli/command.ts)
- 1.x module aliases: [`cli/src/lifecycle/modules.ts`](../cli/src/lifecycle/modules.ts)
- The 1.x layout check and where each file goes: [`cli/src/lifecycle/upgrade.ts`](../cli/src/lifecycle/upgrade.ts), [`cli/src/lifecycle/doctor.ts`](../cli/src/lifecycle/doctor.ts) (`legacyServerLayout`)
- Known defects per version: [`cli/module-changelog.json`](../cli/module-changelog.json)
- Every change, release by release: [`cli/CHANGELOG.md`](../cli/CHANGELOG.md)
