# Praxis redesign: the architecture foundation for agentic development

**Status:** approved direction, ready for implementation
**Owner:** sidhxntt
**Written:** 21 December 2026, against `main` at `6fa12b1` (praxiflow 1.4.6)
**Audience:** Claude Code (or any coding agent) taking over development, and the humans reviewing its pull requests
**Target release:** praxiflow 2.0.0 (a breaking, major release)

---

## 0. How to use this document

You are taking over development of Praxis. This document is the source of truth for the redesign. Read it fully before you change anything.

### 0.1 Read order

1. This document, end to end.
2. `README.md`, `SUMMARY.md`, `docs/architecture.md`, `docs/generation-pipeline.md`, `docs/manifest-system.md`, `docs/praxis-pro.md`.
3. `docs/template-agent-guide.md`. Its bootstrap sequence still applies to every template change: resolve the context bundle, read the manifests and overlays, then the tests.
4. The source files named in section 3 ("Current state").
5. `docs/edge-case-status.md` and `cli/CHANGELOG.md`, so you know which defects were already found and fixed. Do not reintroduce them.
6. For serverless work (phase 4): `2026-12-21-serverless-reference-patterns.md` in this folder.

### 0.2 Working rules

- **Ship in small pull requests**, one slice of one phase at a time. Use the branch naming the repository already uses (`feat/…`, `fix/…`, `docs/…`, `test/…`, `ci/…`). Keep `main` green.
- **Tests come with the change**, not after it. Every phase has acceptance criteria (section 15); a phase is not done until they pass with fresh command output.
- **Never weaken an existing guarantee** without writing down why: atomic staging, exact version pins, lockfile-only installs, SHA-pinned actions, fingerprints, determinism (same config gives byte-identical output), `doctor` exactness.
- **Do not publish to npm, create tags or push releases.** Publishing is the owner's job (`RELEASING.md`). Prepare release notes and stop.
- **Do not handle secrets.** API keys for the evaluation (section 12) live in GitHub repository secrets that the owner sets.
- **Keep records current.** Every user-visible change goes in `cli/CHANGELOG.md`. Every template defect that older projects carry goes in `cli/module-changelog.json` with a `doctor` check and, where safe, a `doctor --fix`. Every architecture change updates `docs/`.
- **Track progress in this document.** Tick the checkboxes in section 15 as phases complete and add the pull request number next to each item. If you make a decision this document leaves open, record it in section 17 with the date and reason.
- **Ask the owner** only for the decisions listed as open in section 17, or for anything that would change a locked decision in section 2. Everything else, decide, record and continue.
- **First action:** create a root `CLAUDE.md` (the repository root has none today) that points to this document, `docs/template-agent-guide.md` and the verification commands in 0.3.

### 0.3 Verification commands (today's)

```bash
npm ci
npm run build:cli
npm --workspace cli test          # Vitest, about 616 tests in 84 files today
npm run docs:check
npm run web:options:check
npm run build:web
node cli/scripts/runtime/verify.mjs --list   # runtime harness targets (generate, install, start, probe);
                                             # run with --tier core|extended|all, --target ID, --mode host|compose
node cli/scripts/runtime/determinism.mjs     # same config twice → identical bytes
```

The runtime harness needs Docker and real services. It runs in `.github/workflows/generated-runtime.yml`; run the heavy tiers there, not locally, if your environment has no Docker daemon.

---

## 1. Why: the product thesis

Two story films on the site (`web/public/films/praxis-flow-story.mp4`, `praxis-pro-story.mp4`) state the problem.

> You ask your AI to build it, and it does, fast. But it picked the stack, guessed the architecture, made up the design. It runs, but do you know what it built? … It deploys, but will it hold? Production needs a foundation, not a guess.

**Thesis.** Coding agents are fast but make a different architectural choice on every prompt, and they skip the operational work that production needs. Praxis gives a project, and the team and agents working on it, **one deliberate, documented, production-ready architecture that is enforced over time**. People choose it once. Agents build features inside it instead of inventing one.

**Primary user.** A developer, or a small team, building with coding agents (Claude Code, Codex, Cursor). Team features (shared presets, decision records, upgrades) are built on top for the same user as they grow.

**Why Praxis and not the alternatives.**

- Framework-platforms such as Encore give agents conventions, an MCP server and verification, but require adopting their SDK and, for deploys, their paid cloud.
- Scaffolders such as Better-T-Stack generate a TypeScript starter and stop there. They are not production-heavy, and they do not enforce anything after day one.
- **Praxis's position:** the discipline agents need (one layout, contracts, generators, verification, enforcement, context) in **ordinary framework code** (Express, Django, Gin, Convex, Supabase) that the team fully owns, with **no runtime dependency on Praxis**, production-ready from the first commit.

Every design choice below should make that sentence more true.

---

## 2. Locked decisions

These came from the owner. Do not change them without asking.

| # | Decision |
|---|---|
| D1 | **One product, one CLI.** Praxis Flow and Praxis Pro merge. The package stays `praxiflow`. There is no "Pro" project type any more; production readiness is the default for everything. |
| D2 | **Architecture is the first question.** `serverless` or `server`. |
| D3 | **Serverless backends:** Convex and Supabase. |
| D4 | **Server backends:** TypeScript + Express, Python + Django/DRF, Go + Gin. **No Rust.** |
| D5 | **Every backend is production-ready**, for every architecture and every framework. There is no thin variant. Express today is the thinnest backend; it becomes as production-heavy as Django and Gin, then heavier where they have gaps. |
| D6 | **Express's way of structuring and modularising code is the canonical pattern.** Django and Gin are restructured to mirror it, in their own idioms. Section 5 defines the contract. |
| D7 | **All 29 operational capabilities stay** and become available on all three server stacks (Express gains every one). |
| D8 | **Frontend changes stay light.** Five frameworks, styling, the 18 heroes and the deploy targets remain. Only the connections to the new backends and a small production baseline change (section 9). |
| D9 | **Full-stack becomes multi-language.** A frontend can pair with any server or serverless backend (section 8). |
| D10 | **The CLI experience is a first-class product requirement.** It is the control surface for people and agents (section 11). |
| D11 | **Praxis is an agent foundation.** It ships a machine-readable architecture record, feature generators, `verify`, architecture enforcement and agent context (section 10). |
| D12 | **The agent evaluation runs on Express only, as the last phase** (phase 7). The 1.4.6 baseline is measured then, from the frozen npm package, alongside the 2.0 build (section 12). Claims are scoped to "measured on Express". |
| D13 | **The Supabase template follows the owner's production Supabase backend.** Its function layout, auth modes, database-enforced rate limits and idempotency, migration discipline, pgTAP harness, env-file and deploy-order rules are the reference; Convex gets the same guarantees in its own idiom. Details: `2026-12-21-serverless-reference-patterns.md`. |

---

## 3. Current state (what exists, where)

Understand this before you restructure it. Most of the engine is reused.

### 3.1 Repository map

| Path | What it is |
|---|---|
| `cli/src/config/schema.ts` | Allowed values for every question (`PROJECT_TYPES`, `FRONTEND_FRAMEWORKS`, `BACKEND_FRAMEWORKS = ["express"]`, …), the `PraxisConfig` union (`LegacyPraxisConfig` for Flow, `ProPraxisConfig` for Pro), schema versions 1/2/3 |
| `cli/src/config/pro.ts` | `proStacks = ["python-django", "go-gin"]`, the 29 `proCapabilities`, `PRO_CAPABILITY_IMPLICATIONS`, `resolveProCapabilities` (closure in canonical order) |
| `cli/src/config/resolver.ts` | Config → ordered module IDs. Two separate branches: Pro (`pro.core`, stack, `pro.capability.*`, `pro.compose`, `pro.kubernetes`, `pro.terraform.*`) and Flow (`base.workspace`, `frontend.*`, `styling.*`, `ui.*`, `backend.express`, `database.*`, `auth.*`, `cache.*`, `deployment.*`) |
| `cli/src/composer/manifest.ts` | Manifest types: overlays, package contributions, env contributions, patches at anchors, framework rewrites, selectors (`language`, `framework`, `projectType`, `proStack`, `capability`, `cloud`, …) |
| `cli/src/composer/compose.ts` | The composer: applies manifests in order in a staging folder, enforces the composer rules, publishes atomically |
| `cli/src/composer/packageManagers.ts` | npm/pnpm/Yarn 1/Bun pins, install policy, workspace files |
| `cli/src/generator/` | `generate.ts`, `staging.ts`, `environment.ts`, Checkov accepted findings |
| `cli/src/workflow/runCreate.ts` | The interactive builder (Clack prompts), plan, confirmation, install, git, next steps |
| `cli/src/cli/` | Command parsing, flags, `--json`, `--dry-run`, `propose`, help, error hints, JSON Schema |
| `cli/src/lifecycle/` | `add`, `doctor` (+`--fix`), `diff`, `client` (OpenAPI → typed TS client), fingerprints, module changelog |
| `cli/src/agentDocs/` | Writes `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md` into generated projects (a snapshot at generation time) |
| `cli/src/mcp/server.ts` | MCP server: `list_options`, `validate_config`, `propose_config`, `dry_run`, `create_project`, `add_module`, `doctor`, `doctor_fix`, `diff` |
| `cli/templates/` | About 90 modules, each a `manifest.json` plus `files/` |
| `cli/scripts/runtime/` | Runtime harness: `verify.mjs` (generate → install → start → probe), `services.mjs`, `probes.mjs` (functional probes per capability), `infra.mjs` (kubeconform, Checkov, tflint), `determinism.mjs` |
| `cli/tests/` | Vitest suites: `config/`, `composer/`, `generator/` (incl. `proMatrix`, `proStacks`, `expressOpenapi`, `proCiFirstPush`), `lifecycle/`, `cli/`, `mcp/`, `ui/`, `agentDocs/` |
| `.github/workflows/` | `ci.yml`, `generated-runtime.yml` (real services, probes, infra validation, determinism), `flow-output.yml`, `heroes-browser.yml`, `ui-matrix.yml`, `publish-cli.yml`, `release.yml`, `secret-scan.yml`, `wiki.yml` |
| `plugin/` | Claude Code plugin: MCP wiring and the `praxiflow` skill |
| `web/` | Next.js site; its questionnaire reads `web/lib/cli-options.json` (the output of `praxiflow options --json`) |
| `docs/` | Wiki source; `docs/superpowers/` holds design specs and plans (this file lives there) |

### 3.2 Facts that shape the redesign

1. **The Express template is thin.** `cli/templates/backend.express/files/typescript/` is `src/server.ts`, `src/lib/env.ts`, `src/lib/shutdown.ts`, a health test and an OpenAPI test. It has a liveness route only (`/health`), `console` logging, a single 500 error handler, no request IDs, no readiness/startup probes, no security headers, no rate limiting, no Dockerfile of its own without the Docker deploy module, and no idempotency or locks.
2. **But Express's structure is the one to keep** (D6). It is:
   - **One composition root** (`src/server.ts`), the only file that wires the application, with named anchors where modules plug in: `// @praxis:imports`, `// @praxis:middleware`, `// @praxis:startup`.
   - **An ordered lifecycle.** Environment first, then module startup hooks, then `listen`. Modules register cleanup by pushing onto `shutdownTasks`, and `createShutdown` runs one memoised shutdown that closes the server and then every task.
   - **Adapters in `src/lib/`** (`env.ts`, `shutdown.ts`, and modules add `cache.ts`, `prisma.ts`).
   - **Feature folders** that own their routes and logic (`src/auth/routes.ts`, `tokens.ts`, `validation.ts`, `require-auth.ts`).
   - **Health registered before every other middleware**, so probes never depend on auth or services.
   - **`START_SERVER=false`** lets tests import the app without listening or connecting.
   - **An OpenAPI contract** (`openapi/openapi.yaml`) that a generated test keeps in step with the router.
3. **Django and Gin are production-grade but shaped differently.** Gin has `cmd/api/main.go` plus `internal/{config,database,httpserver,idempotency,locks}`, slog JSON logging, sqlc, migrations, `/api/v1/health/{live,ready,startup}` and graceful shutdown. Django has `config/settings/{base,development,production,test}.py`, `core/{logging,errors,middleware,idempotency,locks,views,urls}`, and DRF errors wrapped as `{"error": {"status", "details"}}`.
4. **Idempotency is not finished.** Django's `core/idempotency.py` is a `Protocol` with a note to implement it with PostgreSQL or Redis "before protecting mutation endpoints". Treat idempotency as unbuilt on every stack.
5. **The capabilities exist only for Django and Gin.** Each `pro.capability.*` manifest selects overlays by `proStack`. Express has none of them. Flow's own `auth.*` and `cache.*` modules overlap with `jwt-auth` and `redis-cache`.
6. **Behavioural probes already exist.** `cli/scripts/runtime/probes.mjs` proves ten capabilities work against real services (jobs, JWT, realtime, Kafka, search, email, object storage, flags, Prometheus, scheduled jobs). Most check over HTTP. This becomes the language-neutral capability spec (section 7.2).
7. **Agent docs are snapshots.** `AGENTS.md` and `ARCHITECTURE.md` are written once at generation time and drift as the code changes.
8. **`add` adds infrastructure modules only.** Nothing generates feature code (routes, services, models).

---

## 4. Target model

### 4.1 The question flow

```text
praxiflow
│
├─ Project name
├─ What are you building?            full-stack │ backend only │ frontend only
│
├─ (backend or full-stack) Architecture?
│    ├─ server
│    │    ├─ Language + framework     TypeScript + Express │ Python + Django │ Go + Gin
│    │    ├─ Database                 PostgreSQL (the only server database; see F2 in 17)
│    │    ├─ Authentication           none │ JWT (built-in) │ Clerk │ Supabase Auth  (+ social login, + fine-grained permissions)
│    │    ├─ Capabilities             grouped multi-select, recommended set pre-ticked
│    │    ├─ Infrastructure           Compose (always) │ + Kubernetes │ + Terraform → AWS │ Azure │ GCP
│    │    └─ Deploy targets           Docker │ Railway │ Render (filtered by what the stack supports)
│    └─ serverless
│         ├─ Platform                 Convex │ Supabase
│         ├─ Authentication           platform auth │ Clerk
│         ├─ Capabilities             only those that apply to the platform (table in 6.4)
│         └─ Environments             dev + prod (+ preview)
│
├─ (frontend or full-stack) Frontend  Next.js │ Vite React │ Vue │ Astro │ Angular
│    ├─ Design                        starter │ one of 18 heroes (Next.js and Vite)
│    └─ Deploy targets                Vercel │ Netlify │ Docker …
│
├─ Package manager (Node parts)       npm │ pnpm │ Yarn 1 │ Bun
├─ Plan: architecture tree, modules, why each was added, commands that will run
└─ Confirm → compose → install → git → verify (optional) → next steps
```

Rules:

- **Production readiness is not a question.** The baseline (section 5.4 for server, 6.3 for serverless, 9.2 for frontend) is always written.
- **Every question has a flag**, as today. New flags: `--architecture server|serverless`, `--stack express|django|gin`, `--platform convex|supabase`. Old flags (`--type pro`, `--stack python-django|go-gin`) are accepted as aliases with a one-line deprecation notice (section 14).
- **Recommended defaults** let a person press Enter through the whole builder and get a sound project: server, Express, PostgreSQL, JWT, recommended capabilities, Compose, Docker, npm.
- **Back navigation.** Any answer can be changed from the plan screen without starting again (section 11.2).

### 4.2 Configuration record: schema version 4

`praxis.config.json` becomes one shape for every project. Sketch (Claude Code writes the real Zod schema and JSON Schema):

```json
{
  "$schema": "https://unpkg.com/praxiflow@2.0.0/schema/praxis.config.schema.json",
  "schemaVersion": 4,
  "praxisVersion": "2.0.0",
  "name": "shop",
  "shape": "fullstack",
  "backend": {
    "architecture": "server",
    "stack": "express",
    "database": "postgres",
    "auth": { "provider": "jwt", "social": false, "fineGrained": false },
    "capabilities": {
      "requested": ["background-jobs", "sentry", "opentelemetry"],
      "resolved": ["redis-cache", "background-jobs", "sentry", "opentelemetry"]
    },
    "infrastructure": { "kubernetes": false, "terraform": null },
    "deployment": ["docker"]
  },
  "frontend": {
    "framework": "next",
    "language": "typescript",
    "styling": "tailwind-shadcn",
    "ui": { "mode": "template", "style": "alpina" },
    "deployment": ["vercel"]
  },
  "packageManager": "npm",
  "packageManagerVersion": "11.17.0",
  "modules": ["…resolved, provenance only…"],
  "fingerprints": "sha256:…"
}
```

A serverless backend replaces `stack`, `database` and `infrastructure` with `"platform": "convex" | "supabase"` and `"environments": ["dev", "prod"]`.

Requirements:

- One Zod schema with a discriminated union on `backend.architecture`. Compatibility checks live there (for example, a Netlify or Vercel target needs a frontend; Terraform needs a cloud; a capability that does not apply to a platform is refused with the reason).
- **Versions 1, 2 and 3 are still read** and normalised to version 4 in memory (mapping table in section 14). Writing always produces version 4.
- `resolved` capabilities are recomputed and verified, never trusted (as today).
- `praxiflow schema` prints the version 4 JSON Schema; `cli/schema/praxis.config.schema.json` is regenerated.

### 4.3 Module taxonomy

Rename modules so the IDs describe the new model. Keep the old IDs as aliases inside `lifecycle/modules.ts`, so `doctor`, `diff` and `add` keep working on 1.x projects.

| Family | New IDs | Replaces |
|---|---|---|
| Workspace | `workspace.fullstack` | `base.workspace` |
| Server stacks | `server.express`, `server.django`, `server.gin` | `backend.express`, `pro.django`, `pro.gin`, and the shared parts of `pro.core` |
| Serverless | `serverless.convex`, `serverless.supabase` | (new); `auth.supabase` frontend client parts move into `serverless.supabase` and a frontend connector |
| Database | `database.postgres` | same ID, extended to all server stacks; `database.mongo` is removed (F2) and kept only as an alias so `doctor` can read 1.x projects |
| Auth | `auth.jwt`, `auth.clerk`, `auth.supabase`, `auth.social`, `auth.fine-grained` | `auth.self-hosted`, `pro.capability.jwt-auth`, `pro.capability.social-auth`, `pro.capability.fine-grained-auth` |
| Capabilities | `capability.<id>` for the rest of the 29 | `pro.capability.<id>`, `cache.redis` (→ `capability.redis-cache`); `cache.memcached` is removed (F3) and kept only as an alias for 1.x projects |
| Infrastructure | `infra.compose`, `infra.kubernetes`, `infra.terraform.shared`, `infra.terraform.{aws,azure,gcp}` | `pro.compose`, `pro.kubernetes`, `pro.terraform.*` |
| Foundation | `foundation.core` (architecture record, agent files, verify, enforcement config, CI) | parts of `pro.core` and `agentDocs` output |
| Frontend | `frontend.*`, `styling.tailwind-shadcn`, `ui.*` | unchanged |
| Deployment | `deployment.*` | unchanged, extended to Python and Go backends where the platform supports them |

Manifest selectors gain `architecture`, `stack` (`express|django|gin`) and `platform` (`convex|supabase`) and drop `proStack` (read as an alias during the transition). Each capability module holds one overlay per stack, selected by `stack`, exactly as `pro.capability.background-jobs` selects by `proStack` today.

The resolver becomes a single function with one ordering rule: **workspace → stack → database → auth → capabilities (canonical order) → infrastructure → foundation → frontend → deployment**. `foundation.core` comes after everything it describes, because it reads the resolved set to write the architecture record.

---

## 5. The backend layout contract (server stacks)

This is the heart of D6. Every server stack follows the same **layers, rules, anchors and contracts**. Each expresses them in its own idiom. Express is the reference implementation, written first.

### 5.1 Layers

| Layer | Responsibility | May depend on |
|---|---|---|
| **Composition root** | Builds the app: loads config, starts platform adapters in order, mounts HTTP, registers shutdown. The only place modules are wired together. | everything |
| **config** | Reads and validates the environment once, at startup, into a typed object. Fails fast with a precise message. Production refuses unsafe defaults (short signing keys, `*` CORS, debug on). | nothing |
| **platform** | Adapters to the outside world: database, cache, queue, mailer, object storage, search, broker, telemetry, logger. Each adapter exposes `start()` and `stop()` and registers with the lifecycle. No business logic. | config |
| **http** | App factory, middleware stack, error mapping, health endpoints, the OpenAPI contract test. No business logic. | config, platform (for health checks only) |
| **modules/&lt;feature&gt;** | Feature slices. Each owns its transport (routes/handlers), service (business logic), repository (data access), schemas (validation, DTOs), errors, jobs and tests. | config, platform, and **only the public entry** of another module |
| **jobs runtime** | Worker and scheduler entry points that run tasks defined in modules. | config, platform, modules |
| **db** | Migrations and queries. | — |

Dependency rules, enforced by tooling (section 10.4):

1. `routes/handlers → service → repository`. Never the reverse. Routes never touch the database.
2. A module imports another module **only through its public entry** (`index.ts`, `__init__.py`, the package's exported API). Never its repository or internals.
3. `platform`, `config` and `http` never import from `modules`.
4. Only the composition root reads `process.env` / `os.environ` / `os.Getenv`; everything else receives config.
5. Every route appears in `openapi/openapi.yaml` and every path there exists in the router (the contract test already does this for Express and Gin; extend it to the new layout and to Django's generated schema).

### 5.2 Express reference layout (TypeScript)

```text
backend/                        (or the repository root for a backend-only project)
├── src/
│   ├── server.ts               composition root; anchors below
│   ├── app.ts                  createApp(deps): builds Express app; used by tests with START_SERVER=false
│   ├── config/
│   │   └── index.ts            loadConfig(): typed, validated (zod); production guards
│   ├── platform/
│   │   ├── lifecycle.ts        registry: start in order, stop in reverse, memoised, timeout
│   │   ├── logger.ts           pino JSON logger; request-scoped child loggers
│   │   ├── database.ts         Prisma client; start = connect, stop = disconnect
│   │   ├── locks.ts            PostgreSQL advisory locks
│   │   ├── idempotency.ts      PostgreSQL-backed idempotency store
│   │   └── …                   cache.ts, queue.ts, mailer.ts, storage.ts … added by capabilities
│   ├── http/
│   │   ├── middleware/         request-id, access-log, security-headers, cors, body-limit,
│   │   │                       rate-limit, idempotency, auth (when selected), error-handler
│   │   ├── errors.ts           AppError hierarchy → the error envelope (5.5)
│   │   ├── health.ts           /api/v1/health/{live,ready,startup}
│   │   └── router.ts           mounts module routers under /api/v1; anchor for routes
│   ├── modules/
│   │   └── <feature>/
│   │       ├── index.ts        public entry: router + service functions other modules may call
│   │       ├── routes.ts       transport only: parse, validate, call service, map result
│   │       ├── service.ts      business logic; pure where possible
│   │       ├── repository.ts   data access only
│   │       ├── schemas.ts      zod request/response schemas (feed OpenAPI)
│   │       ├── errors.ts       feature errors extending AppError
│   │       ├── jobs.ts         background tasks this feature owns (when jobs are selected)
│   │       └── <feature>.test.ts
│   └── jobs/
│       ├── worker.ts           worker entry point (when background-jobs is selected)
│       └── scheduler.ts        scheduler entry point (when scheduled-jobs is selected)
├── prisma/                     schema.prisma, migrations/, seed.ts (seed-data)
├── openapi/openapi.yaml
├── test/                       integration and contract tests (real database in CI)
├── .dependency-cruiser.cjs     generated from the architecture record (10.4)
├── Dockerfile                  multi-stage, lockfile-only install, non-root numeric user, healthcheck
├── docker-compose.yml          (from infra.compose)
├── .github/workflows/ci.yml
├── AGENTS.md  ARCHITECTURE.md  CLAUDE.md
├── praxis.config.json  praxis.architecture.json  praxis.fingerprints.json
└── package.json  tsconfig.json  eslint.config.js  .env.example
```

Express decisions:

- **TypeScript only** for server backends (JavaScript remains for frontends). See F1.
- `server.ts` keeps today's shape and anchors, split so it stays small: `config` → `platform` lifecycle → `createApp` → `listen` → signal handling. `createShutdown` evolves into `platform/lifecycle.ts`, with a per-task timeout and logs.
- `src/lib/` becomes `src/platform/` (adapters) and `src/config/`. Keep one release of re-export shims, or a `doctor` note; existing projects are not auto-restructured (section 14).
- Validation with zod; OpenAPI stays hand-written YAML with the contract test (Gin's approach), and request/response schemas live next to the module in `schemas.ts`. Generating OpenAPI from zod is allowed later if it keeps the file reviewable.

### 5.3 Mapping to Django and Gin

| Contract element | Express | Django/DRF | Go/Gin |
|---|---|---|---|
| Composition root | `src/server.ts` + `src/app.ts` | `config/asgi.py` / `wsgi.py` + `config/settings/*` + `config/urls.py` | `cmd/api/main.go` |
| config | `src/config/index.ts` (zod) | `config/settings/base.py` + `core/config.py` (typed accessor, production guards) | `internal/config/config.go` |
| platform | `src/platform/*.ts` | `platform/` package: `database`, `cache`, `locks.py`, `idempotency.py`, `logging.py`, `telemetry.py` | `internal/platform/<adapter>/` |
| lifecycle registry | `platform/lifecycle.ts` | `platform/lifecycle.py`; ASGI lifespan + Gunicorn hooks | `internal/platform/lifecycle` (ordered `Start`/`Stop` with context) |
| http | `src/http/*` | `http/` package: middleware, `errors.py` (DRF exception handler), `health.py` | `internal/http/` (move from `internal/httpserver`) |
| modules | `src/modules/<feature>/{routes,service,repository,schemas,errors,jobs}.ts` | `modules/<feature>/` Django app: `views.py` (transport), `services.py`, `repositories.py`, `serializers.py`, `models.py`, `errors.py`, `tasks.py`, `tests/` | `internal/modules/<feature>/{handler,service,repository,dto,errors,jobs}.go` |
| public entry | `modules/<feature>/index.ts` | `modules/<feature>/__init__.py` re-exports + `api.py` | exported identifiers of `package <feature>` |
| jobs runtime | `src/jobs/worker.ts` | Celery app in `config/celery.py`, `celery worker` | `cmd/worker/main.go`, `cmd/scheduler/main.go` |
| db | `prisma/` | `modules/*/migrations/` | `db/migrations/`, `db/queries/` (sqlc) |
| architecture enforcement | dependency-cruiser | import-linter | go-arch-lint (or `depguard` rules in golangci-lint) |

Django note: the existing `core/` app splits into `platform/` (adapters) and `http/` (middleware, errors, health). Feature code lives in `modules/<feature>/` apps, and the `services` / `repositories` split is mandatory even though Django developers often put logic in views or models. The rule (views never query, models carry no cross-module logic) is enforced by import-linter contracts.

### 5.4 Production baseline: every server stack, always

Each item has an executable check, in the generated project's tests or CI and in Praxis's own runtime harness.

| Area | Requirement |
|---|---|
| Config | Typed and validated at startup. Missing or invalid values stop the process with the key name. Production refuses: signing keys under 32 characters, `*` CORS, debug mode, default secrets. |
| Logging | Structured JSON (pino / Python JSON formatter / slog). Every line carries the request ID. Sensitive headers and fields are redacted. |
| Request ID | Accepts `X-Request-ID` from trusted proxies, otherwise generates one; echoed in the response and the error envelope. |
| Errors | One error envelope (5.5). No stack traces in production responses. Unknown errors are logged with the request ID and reported to Sentry when selected. |
| Health | `GET /api/v1/health/live` (200 while the process runs), `/ready` (503 `{"status":"unavailable"}` when the database or cache check fails), `/startup`. Registered before auth and all module middleware. |
| Shutdown | SIGTERM/SIGINT: stop accepting, drain in-flight requests (timeout), stop workers, close adapters in reverse order, exit 0. Memoised; a second signal does not run it twice. |
| Security headers | Helmet-equivalent defaults (HSTS in production, no sniffing, frame denial, a strict referrer policy). |
| CORS | Explicit allow-list from config; empty means same-origin only (as Express does today). |
| Limits | Request body size limit, timeouts (header read, request, idle), a rate limit on the auth routes and a global default, both configurable. |
| Idempotency | `Idempotency-Key` middleware for POST/PATCH backed by PostgreSQL (store the request fingerprint, status and body; conflict on a fingerprint mismatch). Finished, not a stub (fact 3.2.4). |
| Locks | PostgreSQL advisory-lock helper for jobs and critical sections. |
| Database | Migrations in the repository, applied by a separate command (never implicitly at web start), pooled connections, statement timeout. |
| API contract | `openapi/openapi.yaml` describes every route; the contract test fails on any mismatch. `praxiflow client` generates the frontend client from it. |
| Tests | Unit tests for services, integration tests against a real PostgreSQL in CI, the contract test, health tests. |
| Container | Multi-stage Dockerfile, installs only from the lockfile, non-root numeric user, no shell or package manager in the runtime image where the stack allows, `HEALTHCHECK` on the live probe. |
| CI | Gitleaks; the stack's lint, type check and tests; dependency audit (npm audit / pip-audit / govulncheck); SAST (Semgrep for Express, bandit for Django, gosec for Gin); Trivy on the image; Checkov with `.checkov.yaml`; Syft SBOM; architecture check (10.4); `praxiflow doctor`. Actions pinned by SHA. Dependabot. |
| Local run | `docker compose up --wait` brings up the API, PostgreSQL and every selected service, published on `127.0.0.1` only. |
| Agent files | `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, `praxis.architecture.json` (section 10). |

Express is the largest gap: everything above except the anchors, CORS, the shutdown core and the OpenAPI contract test is new for Express. Gin and Django are mostly complete; for them the work is the restructure, idempotency, rate limiting and the architecture check.

### 5.5 Shared conventions across stacks

- **Routes** live under `/api/v1`. Health is `/api/v1/health/{live,ready,startup}` on all stacks, with no trailing slash (Django sets `APPEND_SLASH = False` for the API, or uses `re_path`; the paths must be byte-identical so probes, Compose, Kubernetes and the eval grader share them).
- **Error envelope**, extending what Django returns today:

  ```json
  { "error": { "status": 422, "code": "validation_failed", "message": "Email is invalid.", "details": { "email": ["Enter a valid email."] }, "requestId": "01J…" } }
  ```

- **Pagination:** cursor-based, `?limit=&cursor=`, response `{ "items": [...], "nextCursor": "…" | null }`.
- **Environment variable names** are identical across stacks for the same concept (`DATABASE_URL`, `REDIS_URL`, `JWT_SIGNING_KEY`, `CORS_ORIGIN`, `HTTP_ADDRESS` / `PORT` — pick one and alias the other; record it in section 17).
- **Standard anchors** (same names on every stack, comment syntax per language): `@praxis:imports`, `@praxis:config`, `@praxis:platform`, `@praxis:startup`, `@praxis:shutdown`, `@praxis:middleware`, `@praxis:routes`, `@praxis:dependencies`, `@praxis:dev-dependencies`, `@praxis:openapi-paths`, `@praxis:openapi-schemas`, `@praxis:openapi-components`, `@praxis:settings` (Django only). `agentDocs/anchors.ts` documents them, and the architecture record lists them per file.

---

## 6. Serverless architectures

Serverless follows the same **conventions** as section 5 (contracts, typed config, tests, environments, CI, agent files, enforcement) but **not the same folders**, because each platform dictates its own layout. Say so plainly in the generated `ARCHITECTURE.md`.

**The detailed contract for both platforms is `2026-12-21-serverless-reference-patterns.md`** (D13). It refines 6.1–6.3 with the patterns of a Supabase backend running in production; where the two documents differ, the reference-patterns document wins for serverless.

### 6.1 Convex

```text
convex/
├── schema.ts                   tables, indexes, validators (the data contract)
├── <feature>/
│   ├── queries.ts              read functions (public API)
│   ├── mutations.ts            write functions (public API)
│   ├── actions.ts              side effects / third-party calls
│   ├── model.ts                business logic shared by the above (the "service" layer)
│   └── <feature>.test.ts       convex-test + Vitest
├── http.ts                     HTTP actions (webhooks), health endpoint
├── crons.ts                    scheduled functions (scheduled-jobs)
├── auth.config.ts              auth provider
└── _generated/                 Convex-owned (declared as a framework rewrite, rule "owned")
```

Rules: public functions validate arguments with validators; a function calls another feature only through its `model.ts`; no `ctx.db` access outside `model.ts`; every public function has a test.

### 6.2 Supabase

```text
supabase/
├── config.toml
├── migrations/                 SQL migrations (the data contract), each with RLS policies
├── seed.sql
├── functions/<name>/index.ts   Edge Functions (Deno), one folder per function
├── functions/_shared/          shared code: config, errors, auth helpers, logger
└── tests/                      pgTAP tests: every table has RLS enabled and policy tests
```

Rules: every table has RLS enabled and at least one policy test; no service-role key in frontend code (lint rule); Edge Functions validate input and use the shared error envelope.

### 6.3 Serverless production baseline

| Area | Convex | Supabase |
|---|---|---|
| Contract | `schema.ts` validators; generated TypeScript API | migrations + generated database types (`supabase gen types`) |
| Tests | convex-test + Vitest for every public function | pgTAP (RLS, constraints), Deno tests for Edge Functions |
| Local stack | `npx convex dev` (local backend) | `supabase start` (Docker) |
| Environments | dev / prod (+ preview) deployments; env vars per deployment | linked projects per environment; secrets via `supabase secrets` |
| Security | auth on every non-public function; argument validation | RLS on every table; no service-role key client-side; lint for it |
| Observability | error reporting (Sentry) in actions; log streams documented | Sentry in Edge Functions; log drains documented |
| CI | Gitleaks, lint, type check, tests, `convex deploy --dry-run`-style checks where available, `praxiflow doctor` | Gitleaks, lint, type check, `supabase db lint`, pgTAP via `supabase test db`, migration check, `praxiflow doctor` |
| Deploy | `convex deploy` from CI on main, with a deploy key secret | `supabase db push` + `supabase functions deploy` from CI on main |
| Agent files | same set as server stacks | same set as server stacks |

Verify each platform tool's current commands and flags against its documentation at implementation time, and pin CLI versions as the repository pins everything else.

### 6.4 Capabilities on serverless

The CLI only offers what applies. A refused capability gets a one-line reason in the error and in `praxiflow options`.

| Capability | Convex | Supabase |
|---|---|---|
| jwt-auth / social-auth | platform auth or Clerk | Supabase Auth (social built in) or Clerk |
| fine-grained-auth | role checks in `model.ts` helpers | RLS policies + role claims |
| background-jobs / scheduled-jobs | scheduled functions, crons | `pg_cron` / queues / Edge Function schedules |
| email-tasks | action + email provider | Edge Function + email provider |
| object-storage | Convex file storage | Supabase Storage + policies |
| search | Convex search indexes | Postgres full-text search |
| realtime | built in (reactive queries) | Supabase Realtime |
| feature-flags, seed-data, sentry, load-testing, synthetic-monitoring | apply | apply |
| redis-cache, kafka, prometheus, opentelemetry, elk, nginx, kubernetes, terraform, autoscaling, high-availability, edge-protection, database-resilience, disaster-recovery, cloud-secrets, compliance-audit | not applicable (platform-managed); refused with a reason, unless implemented later | same; `compliance-audit` can apply as an audit table + triggers (decide in phase 4) |

---

## 7. Capabilities on the server stacks

### 7.1 Rule

All 29 capabilities work on Express, Django and Gin (D7). The implication graph in `config/pro.ts` stays (moved to `config/capabilities.ts`), and so does the rule that **every capability must change the generated project** (`proStacks.test.ts` today). Auth capabilities move into the auth question (section 4.1) but keep their IDs and implications.

### 7.2 One behavioural spec per capability

Promote `cli/scripts/runtime/probes.mjs` into a language-neutral **capability spec**: for each capability, a list of probes over HTTP (or, where HTTP cannot reach it, a small stack-specific probe program that prints `PRAXIS_PROBE <json>`, as Go and Django do today). The same spec runs against all three stacks in the runtime harness. A capability is done on a stack only when its spec passes there.

Every capability has a spec, including the ones without probes today (sentry with a fake DSN receiver; opentelemetry with a collector that records spans; elk with logs reaching Logstash/Elasticsearch; nginx in front of the API; load-testing runs a short k6 smoke; synthetic-monitoring's check passes; compliance-audit writes an audit row for a mutation; seed-data populates; cloud-secrets / autoscaling / high-availability / Kubernetes / Terraform validated by `infra.mjs`).

### 7.3 Express implementation starting points

Choose a maintained library for each; check maintenance status and pin the exact version on the day you implement. These are starting points, not decisions:

| Capability | Express starting point |
|---|---|
| jwt-auth | `jose`; rotation and revocation semantics identical to Go (single-use refresh, revoke list) |
| social-auth | an OAuth 2/OIDC client (e.g. `openid-client` or `arctic`); server-generated `state`; session secret ≥ 32 chars outside development |
| fine-grained-auth | a policy helper (e.g. CASL) behind `http/middleware/authorize.ts` |
| redis-cache | `redis` (already pinned in `cache.redis`) behind `platform/cache.ts` |
| background-jobs / scheduled-jobs | BullMQ on Redis; `src/jobs/worker.ts`, repeatable jobs for the scheduler |
| email-tasks | Nodemailer via a queued job; Mailpit in Compose (as today) |
| object-storage | `@aws-sdk/client-s3` against Versity Gateway in Compose (path-style, SigV4 presign), as Django/Go do |
| search | the official Elasticsearch client |
| realtime | `ws` + Redis pub/sub; origin allow-list; rooms identical to Go's paths |
| kafka | a maintained Kafka client (check KafkaJS's maintenance status vs Confluent's JavaScript client); topic init in Compose (`kafka-init`, as today) |
| feature-flags | OpenFeature server SDK with an in-memory provider reading `FEATURE_FLAGS` (same format as Go) |
| seed-data | `prisma/seed.ts` + `npm run seed` |
| sentry | `@sentry/node`, sensitive headers removed |
| prometheus | `prom-client`; `http_requests_total`, `http_request_duration_seconds` by route template, as Go |
| opentelemetry | `@opentelemetry/sdk-node` + auto-instrumentation; collector config shared with the other stacks |
| elk | pino → Logstash/Filebeat service in Compose |
| compliance-audit | audit-log middleware + `audit_events` table |
| nginx, kubernetes, terraform, autoscaling, high-availability, cloud-secrets, edge-protection, database-resilience, disaster-recovery, synthetic-monitoring, load-testing | language-neutral templates parameterised by stack (image, port, probe paths, worker commands); generalise the existing Django/Go ones |

### 7.4 Language-neutral infrastructure

Compose, Kubernetes and Terraform templates already exist per stack (`pro.compose/files/{django,go}`). Generalise them into one template per artefact with stack parameters (image name, ports, probe paths, worker/scheduler commands, migration command), so a new stack or capability needs a parameter, not a new file set. The probe paths are identical across stacks (5.5), which makes this straightforward.

---

## 8. Full-stack, across languages

### 8.1 Layout

```text
my-app/
├── frontend/                   any of the five frameworks (Node)
├── backend/                    express | django | gin   — or —   convex/ | supabase/ at the root for serverless
├── docker-compose.yml          frontend + backend + database + selected services (server)
├── .github/workflows/ci.yml    path-filtered jobs per side + an end-to-end job
├── package.json                root scripts (Node is always present in a full-stack project)
├── AGENTS.md  ARCHITECTURE.md  CLAUDE.md
└── praxis.config.json  praxis.architecture.json  praxis.fingerprints.json
```

### 8.2 Requirements

- **Root commands** that work for every backend language: `dev`, `test`, `lint`, `verify`, `api:client`, defined as root `package.json` scripts that call into each side (`cd backend && pdm run …` / `go …` / the backend workspace). Express keeps the npm workspace it has today; Django and Gin are not npm workspaces.
- **The package manager question applies to Node parts only.** Django uses pdm and Gin uses Go modules, as in Pro today.
- **Typed client wiring:** `npm run api:client` runs `praxiflow client backend/openapi/openapi.yaml --out frontend/<path>` (the paths `agentDocs` already documents per framework). CI fails if the committed client is stale.
- **API URL and CORS wiring** for every frontend × backend pair (frontend env var, backend `CORS_ORIGIN`), as `backend.express` does today for its frontends.
- **CI:** one workflow, jobs filtered by path, each side running its own stack CI (5.4); one end-to-end job that brings both up with Compose and calls the API through the frontend's client.
- **Deploy configs** build the right side: Vercel/Netlify for the frontend; Docker/Railway/Render for the backend. Check which platforms support Python and Go services and refuse unsupported combinations with a reason.
- **Serverless full-stack:** the frontend gets the platform client (Convex provider; Supabase client) and env wiring. No Compose for the backend.

---

## 9. Frontend (light changes)

### 9.1 Changes

1. **Serverless connectors:** Convex provider and client setup for Next.js, Vite React, Vue, Astro and Angular, where Convex supports the framework (refuse with a reason where it does not); extend the existing Supabase client (Next.js and Vite today) to Vue, Astro and Angular.
2. **Typed API client** for all three server stacks through the existing `praxiflow client` path.
3. **A small production baseline** (9.2).

### 9.2 Frontend baseline

- Environment variables validated at build time (missing public API URL fails the build with the key name).
- Security headers where the framework or host config allows (Next.js `headers()`, `netlify.toml`, `vercel.json`).
- An error boundary / error page and a not-found page in the starter.
- Everything that exists stays: lint, tests, CI with frozen installs, Dependabot, `DESIGN.md`, self-hosted fonts.

No redesign of heroes, the gallery or the five framework templates.

---

## 10. The agent foundation

This is what makes Praxis "a foundation for agents" rather than a scaffolder.

### 10.1 The architecture record: `praxis.architecture.json`

Generated from the resolved modules, fingerprinted like other foundation files, and regenerated by `praxiflow sync` (10.5). It is the **single machine-readable source** from which the agent files and the enforcement configs are written.

```json
{
  "architectureVersion": 1,
  "stack": "express",
  "layers": [
    { "id": "config", "paths": ["src/config/**"], "mayImport": [] },
    { "id": "platform", "paths": ["src/platform/**"], "mayImport": ["config"] },
    { "id": "http", "paths": ["src/http/**"], "mayImport": ["config", "platform"] },
    { "id": "modules", "paths": ["src/modules/*/**"], "mayImport": ["config", "platform", "modules:public"] },
    { "id": "jobs", "paths": ["src/jobs/**"], "mayImport": ["config", "platform", "modules:public"] }
  ],
  "moduleRules": { "publicEntry": "index.ts", "internal": ["repository.ts", "schemas.ts", "errors.ts"] },
  "contracts": { "openapi": "openapi/openapi.yaml", "database": "prisma/schema.prisma" },
  "anchors": { "src/server.ts": ["imports", "config", "platform", "startup", "shutdown"], "src/http/router.ts": ["routes"] },
  "features": ["users", "orders"],
  "capabilities": ["redis-cache", "background-jobs", "sentry"],
  "commands": { "dev": "npm run dev", "test": "npm test", "verify": "npx praxiflow@2.0.0 verify", "migrate": "npm run migrate" },
  "generators": ["resource", "endpoint", "job", "migration"]
}
```

### 10.2 Feature generators

New `add` subcommands that write **feature code** the Praxis way, on every stack (and the serverless equivalents):

| Command | Writes |
|---|---|
| `praxiflow add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]` | the module folder (routes/handlers, service, repository, schemas, errors, tests), the model and a migration, the OpenAPI paths and schemas, router registration at the anchor, the architecture record's `features` |
| `praxiflow add endpoint <module> <METHOD> <path>` | a handler + service function + schema + OpenAPI entry + test in an existing module |
| `praxiflow add job <module> <name> [--schedule "0 3 * * *"]` | a task in the module's `jobs` file, worker registration, a test (requires `background-jobs`, or `scheduled-jobs` with `--schedule`) |
| `praxiflow add migration <name>` | an empty migration in the stack's tool |

Requirements: each is deterministic, idempotent (refuses to overwrite, with a message), supports `--dry-run` and `--json`, passes the project's own lint, type check, tests and architecture check immediately after running, and is exposed as an MCP tool (`add_resource`, `add_endpoint`, `add_job`, `add_migration`). The generated code is ordinary code that agents and people then edit. Section 15 lists the acceptance tests.

### 10.3 `praxiflow verify`

One command an agent runs to check its own work, with one machine-readable result:

1. Static: format, lint, type check, architecture check (10.4), OpenAPI contract, `doctor`.
2. Tests: unit, then integration against real services.
3. Runtime (unless `--fast`): `docker compose up --wait` (server) or the platform's local stack (serverless), migrate, seed, call the health endpoints, run the capability probes for the selected capabilities (section 7.2), tear down.

Output: human summary by default; `--json` gives `{ "ok": bool, "steps": [{ "id", "ok", "durationMs", "findings": [{ "file", "line", "rule", "message", "fix" }] }] }`. Exit codes in section 11.5. Each finding says how to fix it. `verify` ships inside every generated project (as a `praxiflow` invocation pinned to the project's Praxis version, like the existing CI `doctor` step) and runs in its CI.

### 10.4 Architecture enforcement

- **Generated config per stack**, written from `praxis.architecture.json`: `.dependency-cruiser.cjs` (Express), an `[tool.importlinter]` section in `pyproject.toml` (Django), `.go-arch-lint.yml` or golangci-lint `depguard` rules (Gin), lint rules for Convex (`ctx.db` only in `model.ts`) and a SQL lint plus RLS tests for Supabase.
- **Praxis-level checks** in `doctor --architecture` (and therefore `verify` and CI): every route in OpenAPI and vice versa; every module has a public entry and a test; nothing reads the environment outside config; no file outside the declared layers (warning, with `praxiflow explain` output); the anchors still exist.
- A violation fails CI with the rule, the file, the line and the fix.

### 10.5 Living agent context

- **`praxiflow sync`** regenerates `AGENTS.md`, `ARCHITECTURE.md`, the folder notes and the enforcement configs from the current record and code. It is safe to run any time, and leaves files the user edited alone unless `--force` (the fingerprint logic already tells the two apart). `doctor` reports stale agent files; CI fails on them.
- **Folder notes:** a short `README.md` (or `AGENTS.md`) inside `src/modules/`, `src/platform/`, `src/http/` (and the equivalents on each stack), saying what belongs there, what does not, and which generator to use.
- **`praxiflow explain <path>`** prints the layer, its rules, what may import it, the generator to use, and the relevant docs. `--json` for agents; MCP tool `explain`.
- **MCP parity:** every CLI command that reads or changes a project has an MCP tool with the same inputs and outputs: `verify`, `explain`, `sync`, the generators, `status` and `upgrade`, alongside the existing nine. Tests assert the parity (`tests/mcp/`).
- **The Claude Code plugin skill** (`plugin/skills/praxiflow/SKILL.md`) is rewritten around the new flow: propose → create → for each feature use generators → edit → `verify` → never hand-roll structure the generators cover.

### 10.6 Team features

- **Presets** (`extends`, already supported) carry the architecture: a team pins stack, capabilities and conventions once.
- **Decision records:** `docs/decisions/0001-architecture.md` written at generation (what was chosen and why, from the plan screen's reasons), and a template for later records. `praxiflow add` and `upgrade` append a record when they change the architecture.
- **Upgrades:** `praxiflow upgrade` (new) shows the `diff` between the project and the foundation of a newer Praxis version and applies the changes it can apply safely (fingerprint-exact files), listing the rest. It builds on `diff` and `doctor --fix`.

---

## 11. CLI experience

The CLI is the control surface for people and agents (D10). Treat its output as a product.

### 11.1 Commands

| Command | Purpose |
|---|---|
| `praxiflow` (outside a project) | the builder (4.1) |
| `praxiflow` (inside a project) | **status view**: architecture summary, drift (`doctor`), stale agent files, modules and capabilities that can be added, available upgrade, suggested next command |
| `praxiflow create <name> [flags]` | non-interactive create (the bare `praxiflow <name> --…` form keeps working) |
| `praxiflow add <module | resource | endpoint | job | migration> …` | add infrastructure or feature code |
| `praxiflow verify [--fast] [--json]` | 10.3 |
| `praxiflow doctor [--fix] [--architecture]` | drift and known defects |
| `praxiflow diff` | foundation diff |
| `praxiflow upgrade` | 10.6 |
| `praxiflow sync` | 10.5 |
| `praxiflow explain <path>` | 10.5 |
| `praxiflow client <openapi> --out <dir>` | typed client (exists) |
| `praxiflow options`, `schema`, `propose`, `mcp` | exist; update for v4 |

### 11.2 Interaction design

- **One question at a time**, with a one-line hint under each option and the recommended option marked.
- **Back navigation:** Clack has no built-in back step, so implement the builder as a state machine over the answers, where any step can be revisited from the plan screen ("Change: architecture / stack / capabilities / …") without losing later answers that are still valid. Answers made invalid by a change are re-asked, with a note saying why.
- **The plan screen shows the architecture before anything is written:** the folder tree; each module with one line on what it adds; implied modules with the reason ("Redis — needed by background jobs"); the commands that will run; the package manager and its pinned version. `--dry-run` prints the same plan.
- **Progress:** each step with its duration; long steps (installs) show live output only on failure; the run ends with next steps printed outside any frame, so they paste straight into a shell (as today).
- **Errors** say what happened, why, and the exact command or flag that fixes it (as `errorHints.ts` does today); unknown commands, flags and values suggest the closest valid one.
- **Calm output:** colour only for meaning (success, warning, error), `NO_COLOR` and non-TTY respected, no splash outside an interactive TTY (as today).
- **Speed:** measure cold start (`praxiflow --version`, `praxiflow options --json`) and keep it under a budget recorded in a test (start with 300 ms on CI hardware; tighten once measured). Lazy-load heavy modules (MCP SDK, gallery).
- **Offline:** templates ship in the package; only installs need the network.
- **Shell completion:** `praxiflow completion bash|zsh|fish`.
- **Help:** `--help` on every command starts with examples, then options grouped by purpose (as `help.ts` does today).

### 11.3 Agents

- Every interactive question has a flag; every command runs with no TTY.
- `--json` output has a **versioned, documented schema** per command (`praxiflow schema --output <command>`), tested.
- `--dry-run` everywhere something is written.
- The same command with the same inputs gives the same output (determinism test extended to the new commands).

### 11.4 Testing the CLI itself

- Snapshot tests of the rendered output of every builder screen, the plan, each command's success and failure output, in TTY and non-TTY modes (strip timing).
- An interaction test that drives the builder through keypresses (including back navigation) and checks the resulting config.
- `--json` outputs validated against their schemas.
- The cold-start budget test.

### 11.5 Exit codes

| Code | Meaning |
|---|---|
| 0 | success |
| 1 | the command ran and found problems (verify/doctor findings, tests failed) |
| 2 | usage error (unknown command, flag or value; missing required flag without a TTY) |
| 3 | environment error (missing tool such as `docker`, `pdm`, `go`; nothing was written) |
| 4 | composition error (conflict, missing anchor; staging discarded, nothing written) |
| 5 | post-generation step failed (install, git); the project is kept and the finishing command is printed |
| 130 | interrupted (Ctrl-C); staging removed |

---

## 12. The agent evaluation (Express only)

Purpose: prove, with an independent and reproducible experiment, that agents build better on a Praxis foundation. It runs **last** (phase 7), against both **1.4.6** (the baseline, installed from npm, where it is frozen) and the 2.0 build. The difference measures the redesign. Until then, the no-agent production-readiness probes of 12.3 run at the end of phase 1 as an early signal.

Model access: the pilot may run on the owner's Claude subscription (headless Claude Code) instead of API credits; the full study uses a pinned API model when credits exist (F5).

### 12.1 Arms

| Arm | Starting point |
|---|---|
| A — bare | empty folder + "build it, production-ready" |
| B — generic starter | a popular minimal Express + TypeScript starter (pin the exact one and its commit) |
| C — Praxis | a Praxis Express project, with `AGENTS.md`, MCP tools, `verify` and generators (whatever the version under test ships) |
| D — Praxis without agent context (optional) | arm C with `AGENTS.md`, `CLAUDE.md`, MCP and `verify` removed |

### 12.2 Tasks

Written as YAML in `eval/tasks/`: prompt, a fixed API contract (paths, methods, request and response shapes) so every arm is graded the same way, the hidden tests, and the probes that apply.

- **Greenfield** (about 3): e.g. a booking API with sign-in, bookings, and a reminder email job.
- **Day-two features** (about 8): add an endpoint, add a background job, add cursor pagination, protect a route, add a field with a migration, fix a seeded bug, add input validation, add a rate limit.
- **Sequences** (about 2): 8–10 tasks in order on one repository, each in a fresh agent session, measuring accumulated drift.
- **Held-out set:** at least a quarter of the tasks are never used while developing Praxis; some are written by someone other than the owner.

### 12.3 Metrics (graded without Praxis's own tools)

The grader must not use `doctor`, `verify` or any Praxis code, or it grades Praxis by its own rules.

| Metric | Measured by |
|---|---|
| Correctness | hidden black-box HTTP tests per task |
| Production readiness | probes: readiness 503 with the database stopped; SIGTERM drains in-flight requests; migrations apply on a clean database; Docker image builds and starts; no secrets in the repository; password hashing is a modern KDF; the CI file exists and passes |
| Security | findings from Semgrep, Gitleaks, Trivy, npm audit |
| Consistency | the same task run 5× → similarity of folder layout and dependency sets |
| Drift | after a sequence: layering violations under a neutral rule set; earlier tasks' hidden tests still passing |
| Cost | tokens, wall time, tool calls, retries |
| Reviewability | diff size, files touched; blind human rating on a sample |

### 12.4 Fairness rules

- Same model (pin the ID), same agent harness (Claude Code headless, `claude -p`, pinned version), same prompt, same tool access, same network, same token and turn limits.
- At least 5 runs per arm × task (3 for the pilot). Report means with confidence intervals.
- **Preregistration:** commit `eval/PREREGISTRATION.md` (metrics, thresholds, analysis) before the first scored run.
- **Grader calibration first:** a reference solution must pass and a deliberately broken one must fail, for every task, before any agent run is scored.
- Optionally a second agent (Codex CLI) so the claim is about agents, not one model.
- Publish tasks, harness, raw transcripts and results.

### 12.5 Harness

```text
eval/
├── tasks/                 task YAML, contracts, hidden tests, reference solutions
├── arms/                  setup scripts for A–D
├── runner/                one clean container per run: set up arm, run agent with budget, collect repo + transcript
├── grader/                tests, probes, scanners, structure and drift metrics (no Praxis code)
├── report/                aggregate → report.md + a JSON results file
└── PREREGISTRATION.md
```

Runs in GitHub Actions (`.github/workflows/eval.yml`, `workflow_dispatch` only, never on pull requests), with `ANTHROPIC_API_KEY` as a repository secret set by the owner, a matrix over arm × task × repeat, Docker services per job, artefacts uploaded. A spend limit is set by the owner in the Anthropic console.

**Pilot:** about 8 tasks × arms A/B/C × 3 repeats ≈ 72 runs, Express only. Expand after the pilot shows which metrics move.

---

## 13. Testing strategy for Praxis itself

| Layer | What | Where |
|---|---|---|
| Unit | schema, resolver, capability closure, composer rules, generators' code builders | `cli/tests/` (Vitest) |
| Generator contracts | each module × relevant selectors composes; anchors exist; output differs with and without each capability; determinism | `cli/tests/generator/` |
| Generated project checks | every generated project's own lint, type check, unit tests, architecture check | the runtime harness |
| Capability specs | section 7.2 probes, all three stacks, real services | `generated-runtime.yml` |
| Infrastructure | kubeconform, Checkov, tflint, `terraform validate` | `infra.mjs` |
| First push | generated CI passes on a real GitHub push (as `proCiFirstPush.test.ts` guards) | owner-run repositories, then recorded |
| CLI | snapshots, interaction, `--json` schemas, cold-start budget | `cli/tests/cli/` |
| Agent eval | section 12 | `eval/` |

**Keeping the matrix affordable:** pull requests run a representative set (each stack × recommended capabilities, each stack × no capabilities, each capability on one stack, each frontend × one backend per language); the full matrix runs nightly and before a release.

---

## 14. Compatibility and migration

- **Major version:** 2.0.0. The project layout of generated server backends changes, so 1.x projects are not restructured automatically.
- **Configs v1–v3 are read** and normalised to v4:

| v1–v3 | v4 |
|---|---|
| `projectType: "fullstack" \| "frontend" \| "backend"` | `shape` with the same value; `backend.architecture: "server"`, `stack: "express"` |
| `projectType: "pro-backend"` | `shape: "backend"`, `architecture: "server"`, `stack` from `pro.stack` (`python-django` → `django`, `go-gin` → `gin`) |
| `backend.auth: "self-hosted"` | `auth.provider: "jwt"` |
| `backend.auth: "clerk" \| "supabase"` | `auth.provider` same |
| `pro.requestedCapabilities` containing `jwt-auth` / `social-auth` / `fine-grained-auth` | `auth.provider: "jwt"` / `auth.social: true` / `auth.fineGrained: true` |
| `backend.cache: "redis"` | `capabilities.requested` + `redis-cache` |
| `backend.cache: "memcached"` | `capabilities.requested` + `redis-cache`, with a notice (F3) |
| `backend.database: "mongo"` | `database: "postgres"`, with a notice that MongoDB is no longer offered and that Convex is the document-style option (F2) |
| `language: "javascript"` with a backend | backend generated in TypeScript, with a notice; a JavaScript frontend stays JavaScript (F1) |
| `deployment` | split into `backend.deployment` / `frontend.deployment` by target type |

- **Old flags** are accepted with a deprecation line: `--type pro` → `--architecture server`, `--stack python-django|go-gin` → `--stack django|gin`, `--backend express` (if used).
- **1.x generated projects:** `doctor` keeps working through module ID aliases. `praxiflow upgrade` on a 1.x project explains that 2.0 changed the layout, offers to generate a 2.0 project from the same (normalised) config into a new folder (`--out`), and lists what to move. No in-place restructure.
- **Website and docs** move to one product (section 17, F4). `web/lib/cli-options.json` is regenerated; `npm run web:options:check` must pass.

---

## 15. Phases, deliverables and acceptance criteria

Each phase ends with a green `main`, an updated `cli/CHANGELOG.md` (under an "Unreleased — 2.0.0" heading), updated docs and the checkboxes below ticked with PR numbers.

### Phase 1 — The contract and the Express foundation

- [ ] Root `CLAUDE.md`
- [ ] Schema v4 + normalisation of v1–v3 (14) + JSON Schema; resolver as one function (4.3); module renames with aliases
- [ ] `server.express` rebuilt to the layout (5.2) with the full baseline (5.4) and shared conventions (5.5)
- [ ] `foundation.core`: `praxis.architecture.json`, regenerated agent files, folder notes, decision record 0001
- [ ] Generators on Express: `add resource|endpoint|job|migration` (+ MCP tools)
- [ ] `praxiflow verify` (static, tests, runtime) on Express (+ MCP tool)
- [ ] Architecture enforcement on Express (dependency-cruiser + `doctor --architecture`)
- [ ] `praxiflow sync`, `explain`, status view
- [ ] CLI foundations: state-machine builder with back navigation, plan screen with the tree and reasons, exit codes (11.5), CLI snapshot tests, cold-start budget test
- [ ] No-agent production-readiness probes (12.3) run against a fresh phase 1 Express project and a generic starter; results recorded in `docs/superpowers/results/phase-1-probes.md`

Acceptance:
- A fresh Express project passes `praxiflow verify` (full), its CI on a first push to GitHub, Checkov, Trivy and Semgrep with no unaccepted findings.
- `add resource orders --fields …` followed by `verify` passes with no edits; so do 10 generator runs in sequence.
- A deliberately layered violation (route importing a repository of another module) fails `verify` with the rule and fix.

### Phase 2 — All 29 capabilities on Express

- [ ] Capability spec format (7.2) and a spec for every capability, including those without probes today
- [ ] Express implementation of every capability (7.3), each passing its spec against real services
- [ ] Language-neutral Compose/Kubernetes/Terraform templates (7.4), Django and Gin regenerated through them with unchanged behaviour

Acceptance: every capability's spec passes on Express in `generated-runtime.yml`; the all-capabilities Express profile passes Checkov, tflint and kubeconform; Django and Gin capability specs still pass (no regression).

### Phase 3 — Django and Gin on the contract

- [ ] `server.django` restructured (5.3): `platform/`, `http/`, `modules/`, lifecycle, finished idempotency, rate limits, shared conventions, import-linter
- [ ] `server.gin` restructured (5.3): `internal/platform`, `internal/http`, `internal/modules`, lifecycle, finished idempotency, rate limits, arch lint
- [ ] Generators, `verify`, enforcement and `explain` on both
- [ ] All capability specs pass on both

Acceptance: the phase 1 acceptance list holds for Django and Gin (except the eval); health paths, error envelope and env names are byte-identical across the three stacks (a cross-stack conformance test asserts it).

### Phase 4 — Serverless

- [ ] `serverless.convex` (6.1, 6.3) with generators (`add resource` → schema, model, queries, mutations, tests), `verify`, enforcement
- [ ] `serverless.supabase` (6.2, 6.3) with generators (`add resource` → migration with RLS, policy tests, types), `verify`, enforcement
- [ ] Capability applicability (6.4) in the schema, `options` and the builder, each refusal with a reason

Acceptance: a fresh project on each platform passes `verify` against the local platform stack and its CI on a first push; `add resource` followed by `verify` passes.

### Phase 5 — Full-stack across languages and the frontend changes

- [ ] Full-stack layout, root commands, CI, Compose, deploy wiring for every frontend × {Express, Django, Gin, Convex, Supabase} (8)
- [ ] Typed client wiring with the staleness check
- [ ] Frontend connectors and baseline (9)

Acceptance: a representative set (each frontend once, each backend once, all pairs nightly) passes generation, install, build, `verify` and an end-to-end call from frontend client to backend.

### Phase 6 — One product, CLI polish, release preparation

- [ ] Unified builder complete (4.1), every flag, `options --json`, `propose` updated for v4 and for serverless descriptions
- [ ] `upgrade` (10.6), completion, help, all CLI snapshots final
- [ ] MCP parity test; plugin skill rewritten
- [ ] Docs and Wiki rewritten for one product; website questionnaire regenerated; site copy updated (owner reviews)
- [ ] `cli/CHANGELOG.md` 2.0.0 section; `RELEASING.md` checked; release notes drafted for the owner

Acceptance: every command in 11.1 has snapshot tests, `--json` schema tests and an MCP tool where it changes or reads a project; `npm run check` and the full nightly matrix pass.

### Phase 7 — Agent evaluation (last)

- [ ] `eval/` harness (12.5), task set with contracts, hidden tests and reference solutions; at least a quarter held out
- [ ] Grader calibrated: every reference solution passes, every broken solution fails
- [ ] `eval/PREREGISTRATION.md` committed before any scored run
- [ ] `.github/workflows/eval.yml` (manual dispatch; secret named, not set)
- [ ] Pilot (arms A/B/C, Claude Code pinned) on **1.4.6** from npm and on the 2.0 build; `eval/results/pilot/report.md` committed
- [ ] Full study with Codex CLI as a second agent, when credits exist

Acceptance: the pilot completes, the report shows every metric per arm with intervals and compares 1.4.6 with 2.0, and the grader contains no Praxis code (a test asserts it imports nothing from `cli/`).

---

## 16. Risks and how to handle them

| Risk | Mitigation |
|---|---|
| The matrix grows beyond what CI and one owner can maintain | capability specs shared across stacks; language-neutral infra templates; representative PR matrix + nightly full matrix (13) |
| Generators produce code that drifts from hand-written templates | generators and templates share the same code builders; tests compose a project, run every generator, then run the project's own checks |
| Enforcement is too strict and blocks real work | rules come from the architecture record; teams change the record deliberately (`sync`) and record why (decision records); warnings vs errors are explicit |
| Agent files go stale | `sync` + `doctor` + CI failure on stale files |
| Eval results disappoint | that is a result; publish it, find which metric failed, fix the foundation, re-run. Never change the preregistered metrics after seeing data |
| Serverless platforms change their CLIs | pin versions; a nightly job creates and verifies one project per platform |
| Hero image licence (finding F15, still open) | unchanged by this work; owner action |

---

## 17. Decisions log

### Final decisions (settled by the owner on 21 December 2026)

These replace the open questions O1–O5. Treat them like the locked decisions in section 2.

| ID | Question | Decision | Why |
|---|---|---|---|
| F1 (was O1) | JavaScript for Express backends? | **No. Server backends are TypeScript only.** JavaScript stays for frontends. v1–v3 configs with a JavaScript backend generate a TypeScript backend, with a notice. | A JavaScript Express would double every production file, generator and capability. Typed config, typed request schemas and type checks are part of how agents catch their own mistakes. |
| F2 (was O2) | Keep MongoDB? | **No. Drop it on every stack.** PostgreSQL is the only server database. v1–v3 configs with MongoDB generate PostgreSQL, with a notice that names Convex as the document-style option. *(Changed from the earlier default, "Express only".)* | Idempotency, locks, migrations, audit tables, seed data and readiness checks are built on PostgreSQL. MongoDB for one stack would need a second implementation of each, break "the same architecture everywhere" and add to the matrix risk (section 16). Prisma has no migrations for MongoDB, which conflicts with "migrations in the repository". |
| F3 (was O3) | Keep Memcached? | **No. Drop it.** `redis-cache` covers caching on all stacks. v1–v3 configs with Memcached normalise to `redis-cache`, with a notice. | Jobs, realtime and rate limiting need Redis anyway; a second cache adds nothing. |
| F4 (was O4) | Product name after the merge | **"Praxis"**, with the tagline **"the architecture foundation for agentic development"**. The npm package and command stay `praxiflow`. "Flow" and "Pro" are retired from the site and docs. | One product with two names would blur "production by default". The npm package, the claimed look-alike names and the site are already invested in `praxiflow`. "Praxis" alone is a common name, so the tagline carries the distinction. |
| F5 (was O5) | The agent in the evaluation | **Claude Code, version pinned, for the pilot.** Codex CLI joins as a second agent in the full study, not the pilot. | One agent is enough to see whether there is an effect. A second agent supports the claim "agents do better with Praxis" rather than "Claude does better with Praxis". |

### Decisions made during implementation

Record each as: date — decision — reason — PR.

- 2026-12-21 — The Supabase serverless template follows the owner's production Supabase backend; Convex gets the same guarantees in its own idiom (D13, `2026-12-21-serverless-reference-patterns.md`) — the owner asked for "the same kind" of backend that already runs in production, rather than a design from documentation alone — PR pending.
- 2026-12-21 — Convex mirrors the Supabase template one-to-one (same `_shared/`, transport/handler split, auth modes, rate limit, idempotency, env, secret preflight, deploy check, generators). The auth mode of each Convex function is declared with a `// @praxis:auth <mode>` comment that `doctor --architecture` reads — keeps the declaration next to the code without a Praxis-only config file — PR pending.
- 2026-12-21 — The agent evaluation moves from phase 0 to phase 7 (last). The 1.4.6 baseline stays reproducible from npm; phase 1 records the no-agent probes instead — the owner has no agent API credits now, and no phase depends on eval results — PR pending.
- 2026-12-21 — GitHub Actions stay disabled during the 2.0 work (owner decision for development speed). Each slice is verified locally with the commands in 0.3, Docker, Deno, Go, PDM and the Supabase CLI; CI is re-enabled before release — PR pending.
- 2026-12-21 — 2.0 work lands on the integration branch `feat/praxis-2`; slices are built on their own branches and merged into it after review. Nothing is pushed until the owner asks — PR pending.

---

## 18. Glossary

- **Architecture record:** `praxis.architecture.json`, the machine-readable description of layers, rules, contracts, anchors, features, capabilities and commands.
- **Anchor:** a `@praxis:<name>` comment where modules and generators insert code.
- **Capability:** an operational feature (jobs, tracing, Kubernetes, …) with an implementation per stack and a behavioural spec.
- **Capability spec:** language-neutral probes that prove a capability works against real services.
- **Composition root:** the one file that wires an application together.
- **Foundation:** the generated project's architecture, baseline, contracts, agent files, enforcement and `verify`.
- **Generator:** a `praxiflow add` subcommand that writes feature code in the project's architecture.
- **Intent record:** `praxis.config.json`, what the user asked for.
- **Stack:** a server language + framework (`express`, `django`, `gin`). **Platform:** a serverless backend (`convex`, `supabase`).
