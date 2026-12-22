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

- [x] Root `CLAUDE.md` (`d9ddc9a`)
- [x] Schema v4 + normalisation of v1–v3 (14) + JSON Schema; resolver as one function (4.3); module renames with aliases (wave 1, `feat/p2-core-contract`)
- [x] `server.express` rebuilt to the layout (5.2) with the full baseline (5.4) and shared conventions (5.5) (waves 1–2, `feat/p2-server-express`, `feat/p2-express-switchover`)
- [x] `foundation.core`: `praxis.architecture.json`, regenerated agent files, folder notes, decision record 0001 (waves 1–2, `feat/p2-foundation-lib`, `feat/p2-express-switchover`)
- [x] Generators on Express: `add resource|endpoint|job|migration` (+ MCP tools) (wave 2, `feat/p2-generators-express`; `add job` refuses until phase 2 brings background-jobs to Express)
- [x] `praxiflow verify` (static, tests, runtime) on Express (+ MCP tool) (waves 1–2, `feat/p2-cli-platform`, `feat/p2-verify-express`)
- [x] Architecture enforcement on Express (dependency-cruiser + `doctor --architecture`) (wave 2, `feat/p2-verify-express`)
- [x] `praxiflow sync`, `explain`, status view (wave 2, `feat/p2-sync-explain-status`)
- [x] CLI foundations: state-machine builder with back navigation, plan screen with the tree and reasons, exit codes (11.5), CLI snapshot tests, cold-start budget test (waves 1–2, `feat/p2-cli-platform`, `feat/p2-builder-plan`)
- [x] No-agent production-readiness probes (12.3) run against a fresh phase 1 Express project and a generic starter; results recorded in `docs/superpowers/results/phase-1-probes.md` (wave 3, `feat/p2-phase1-probes`: 2.0 passed 8/10, 1.4.6 5/10, starter 5/7 applicable)

Acceptance:
- A fresh Express project passes `praxiflow verify` (full), its CI on a first push to GitHub, Checkov, Trivy and Semgrep with no unaccepted findings.
- `add resource orders --fields …` followed by `verify` passes with no edits; so do 10 generator runs in sequence.
- A deliberately layered violation (route importing a repository of another module) fails `verify` with the rule and fix.

### Phase 2 — All 29 capabilities on Express

- [x] Capability spec format (7.2) and a spec for every capability, including those without probes today (wave 3, `feat/p2-capability-spec`)
- [x] Express implementation of every capability (7.3), each passing its spec against real services (wave 3, `feat/p2-caps-*`; jwt-auth refresh rotation/revocation probes still pending on Express)
- [x] Language-neutral Compose/Kubernetes/Terraform templates (7.4), Django and Gin regenerated through them with unchanged behaviour (wave 3, `feat/p2-infra-neutral`)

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

- 2026-12-21 — [core] 2026-12-21: The engine view (the 1.x shape, schemaVersion 3) is built from the v4 record (config/view.ts) and read by the composer, agent files, workflow and lifecycle. Reason: it keeps generation byte-identical and keeps code outside this slice working; later slices can move their consumers to PraxisConfigV4. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: resolveModuleIds (2.0 IDs) is what praxis.config.json and the --json results record. resolveModules (template folders) is what the composer, ARCHITECTURE.md, fingerprints, doctor, diff and add use while the 1.x templates serve 2.0. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: While a 1.x template serves the server stack, frontend modules are composed right after the workspace, as in 1.x. Reason: backend.express, auth.clerk and auth.supabase patch files the frontend module writes. The recorded IDs keep the spec 4.3 order. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: A template folder named after a new ID takes over from the transition table, except where the ID keeps a 1.x folder name (database.postgres, auth.clerk, auth.supabase, frontend.*, styling.*, ui.*, deployment.*). There the table decides which backends that folder serves. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: PostgreSQL is mandatory on every server backend; database 'none' is normalised to postgres with a notice. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: infrastructure.kubernetes records an explicit choice; Kubernetes implied by another capability shows only in capabilities.resolved (mirroring requested vs resolved). infrastructure.terraform holds the cloud and is required whenever Terraform is chosen or implied. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: Authentication capabilities live in backend.auth (provider jwt means jwt-auth; social; fineGrained) and infrastructure ones in backend.infrastructure; listing them in capabilities.requested is refused with the field to use. fineGrained requires provider jwt. social is allowed with provider none or jwt; Clerk and Supabase Auth include social sign-in. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: Serverless auth uses the same shape as server auth ({provider platform|clerk, social, fineGrained}), following spec 4.2's 'serverless replaces only stack, database and infrastructure'. The serverless backend has no deployment list; the platform deploys. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: On a serverless platform, an implication whose target does not apply is dropped: the platform provides the mechanism. compliance-audit is refused on both platforms for now; Supabase is marked as planned for phase 4. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: capabilities.requested and both deployment lists are canonicalised to catalog order. Docker may appear in either deployment list and composes once. --deploy docker fills every side the project has. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: packageManager is required with Node parts (a frontend, Express or serverless) and refused for a Django or Gin backend on its own. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: A --capabilities list adds the authentication and infrastructure answers it names. For the deprecated --type pro, or a 1.x pro-backend base, the list is the whole selection, as in 1.x; --type pro without --capabilities keeps the 1.x defaults (Django, recommended capabilities, no JWT). The new defaults are Express with JWT and no capabilities; Django and Gin get JWT plus the recommended set. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: A configuration that needs a pending module raises NotAvailableYetError, exit code 2 ('the user must change a choice'; nothing is written), with the new --json error code not_available. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] 2026-12-21: Writing a record always produces v4. A consequence: doctor --fix rewrites a 1.x record as v4 while keeping its old praxisVersion (see open issues). — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] When add rewrites a 1.x record as version 4, $schema points at the running Praxis version's schema, since older schemas cannot describe version 4. praxisVersion keeps the version that wrote the project, or stays absent, so known-defect checks still apply to that version. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [core] A 1.x record is converted whole before the configuration change is applied. Merging field by field across formats is never done. — wave 1, branch `feat/p2-core-contract`.
- 2026-12-21 — [express] 2026-12-21 — PORT is the canonical listen variable for Express; HTTP_ADDRESS (":8080", "0.0.0.0:8080", "8080") is accepted as an alias and may also name the interface. If both are set and their ports disagree, startup fails naming HTTP_ADDRESS. Reason: Node hosting platforms (Railway, Render) set PORT, and the Go service reads HTTP_ADDRESS. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Env names for the Express baseline: TRUSTED_PROXIES (same as Gin), DATABASE_POOL_MAX, DATABASE_STATEMENT_TIMEOUT_MS, DATABASE_CONNECT_TIMEOUT_MS, HTTP_BODY_LIMIT_BYTES, HTTP_HEADERS_TIMEOUT_MS, HTTP_REQUEST_TIMEOUT_MS, HTTP_KEEP_ALIVE_TIMEOUT_MS, RATE_LIMIT_WINDOW_MS / RATE_LIMIT_MAX (default 60000 / 300), AUTH_RATE_LIMIT_WINDOW_MS / AUTH_RATE_LIMIT_MAX (900000 / 20, applied under /api/v1/auth), IDEMPOTENCY_TTL_SECONDS, HEALTH_CHECK_TIMEOUT_MS, SHUTDOWN_DRAIN_TIMEOUT_MS, SHUTDOWN_TASK_TIMEOUT_MS. Django and Gin should use the same names in phase 3. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Health bodies, matching Gin: live 200 {"status":"ok"}; ready 200 {"status":"ready"} or 503 {"status":"unavailable"}; startup 200 {"status":"ready"} once started, otherwise 503. Ready is also 503 before startup finishes and while shutting down. Paths are strict: no trailing slash, case-sensitive. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Error envelope: `details` is omitted when empty. Unexpected 500s carry a generic message in production and the error's message in development; stacks never appear in responses. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Idempotency: the spec says "conflict", so both cases are 409. A reused key with a different fingerprint is `idempotency_key_reused`; a key still in flight is `idempotency_request_in_progress` with Retry-After: 1. The IETF draft would use 422 for the first. Other rules: replays carry `Idempotent-Replayed: true`; 5xx responses are not stored; the fingerprint is SHA-256 of method, originalUrl and key-sorted JSON body; scope is "anonymous" until auth sets a principal; the lock window is request timeout + 5 s; requests without the header are unaffected. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Production placeholder guard: any declared config value containing change-me / changeme / replace-me / placeholder / example-secret is refused in production. .env.example uses DATABASE_URL=postgresql://app:change-me@localhost:5432/app, so a copied example cannot run in production, while local Compose credentials (app:app) still work. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — src/http/router.ts is the one http file allowed to import modules, and only their index.ts. Modules may import only src/http/{errors,validation,pagination}.ts from the http layer. A module's repository.ts and index.ts may touch the database or the generated Prisma client. Rule 4 (only src/server.ts reads process.env) is enforced by ESLint no-restricted-properties, because dependency-cruiser cannot see it. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — `test` runs unit, health and contract tests with no database; `test:integration` needs DATABASE_URL and fails loudly without it rather than skipping. CI runs both, plus a `prisma migrate diff --from-config-datasource --exit-code` drift check. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Runtime: Node 24 (LTS, matching the existing CI templates), TypeScript 6.0.3 (typescript-eslint 8.76.0 supports up to 6.0, not 7.x), Prisma 7.10.1 stable with prisma.config.ts and the pg driver adapter (the generated client goes in src/generated, gitignored and declared as an owned rewrite), and an effect@3.22.6 override for GHSA-7589-6fvf-x4pw. Base images are pinned by tag and digest: node:24.24.0-trixie-slim for build, gcr.io/distroless/nodejs24-debian13:nonroot for runtime. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Migrations are never applied at API start. They run through `migrate` (prisma migrate deploy) or the Dockerfile's `migrate` target as a one-off job. The container HEALTHCHECK is `node dist/server.js healthcheck`, mirroring Gin's `api healthcheck`, so the composition root stays the only reader of the environment. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Shutdown order: mark not-ready, then server.close plus sweeping idle keep-alive connections, closeAllConnections at the drain deadline, then the shutdown anchor (workers), then lifecycle.stop in reverse order, then process.exit with the result. Signal handlers use process.on so a second SIGTERM reaches the memoised shutdown instead of Node's default kill. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [express] 2026-12-21 — Full-stack projects keep base.workspace's ci.yml and get a separate, path-filtered .github/workflows/backend.yml with the backend baseline, in the direction of spec 8.2. The fullstack Dockerfile lives at backend/Dockerfile and uses the repository root as build context. — wave 1, branch `feat/p2-server-express`.
- 2026-12-21 — [supabase] 2026-12-21: The Deno project config and lock for lint/fmt/test live at supabase/functions/deno.json and supabase/functions/deno.lock, not a project-root deno.json. Every command passes `--config supabase/functions/deno.json`. Reason: with a root package.json beside it (Node is always present as the command surface), Deno writes the package.json dependencies into the frozen lock. A full-stack root package.json varies per generation, so a template-shipped lock would fail `deno test`. I tested this both ways. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: Full-stack projects get `supabase:dev|test|lint|types|types:check|verify` plus `deploy:check`/`deploy` root scripts, because base.workspace already owns dev/lint/test (the composer rejects a conflicting script). The CI file is `.github/workflows/supabase.yml`, identical to the backend-only `ci.yml` (a test asserts it). Dependabot ships only for backend-only projects, since base.workspace owns the root dependabot.yml. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: The Supabase CLI 3.7.0 and Deno 2.9.9 are pinned as root devDependencies (both npm packages ship platform binaries as optional dependencies) and as DENO_VERSION/SUPABASE_CLI_VERSION in CI. A test keeps the two in step. deno's postinstall is declared allowBuilds false: it only swaps the bin shim, and the shim works without it. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: These follow Supabase CLI 3 semantics. `db push`, `gen types`, `test db` and `db lint` target the local stack by default, and `--remote` targets the linked project. CI security and performance checks use `supabase issues` because `db advisors` is marked for deprecation. `db lint` is restricted to `--schema public,private` because Supabase's own extensions schema reports an error on a fresh stack. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: The error envelope always contains all five keys: status, code, message, details ({} when empty) and requestId. This keeps it byte-compatible with Django's existing always-present details. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: Rate-limit and idempotency tables live in a non-exposed `private` schema. The RPC functions live in `public` so PostgREST can call them, as `security definer` with `search_path=''`, revoked from public/anon/authenticated and granted to service_role. take_rate_limit returns jsonb {allowed, remaining, retry_after}. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: Idempotency uses claim-then-record. idempotency_replay returns claimed | replay | conflict | in_progress. A 5xx, or any thrown work, releases the claim so the retry runs again. Client errors are not stored, so input is validated before claiming. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: The operational policy file lives at supabase/functions/_shared/operational_policy.json, so it is bundled with the functions. Migrations seed it between `$policy$` markers. A Deno test and the Vitest contract assert the newest block equals the file. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: The public health function fails open, with a warning log, when the limiter's database is unreachable. A liveness probe must not depend on the database. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: Frontend env names are NEXT_PUBLIC_/VITE_/PUBLIC_SUPABASE_URL and *_SUPABASE_PUBLISHABLE_KEY, which takes the publishable or legacy anon key. The shared validator refuses `sb_secret_` keys and JWTs with role service_role. Angular reads src/environments/supabase.environment.ts because Angular builds read no .env file. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [supabase] 2026-12-21: The CI deploy reads four repository secrets: SUPABASE_ACCESS_TOKEN, SUPABASE_DB_PASSWORD, SUPABASE_PROJECT_REF and SUPABASE_FUNCTION_SECRETS (the dotenv contents of .env.production.local, written to a 0600 temp file and deleted). It runs in the `production` environment, in the order secrets → name preflight → db push --remote --yes → functions deploy, all through scripts/deploy.sh. — wave 1, branch `feat/p2-serverless-supabase`.
- 2026-12-21 — [convex] 2026-12-21: Convex env vars are declared in convex/convex.config.ts (defineApp({ env })) and read through the generated `env` in _shared/config.ts, not process.env. Reason: Convex's current docs recommend it; a deploy missing a required name is refused with the name; Convex also refuses to delete a required variable. Only auth.config.ts reads process.env, because Convex evaluates it separately. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: Rate limiting uses its own rateLimits table and the takeRateLimit internal mutation, not @convex-dev/rate-limiter. Reason: the same hashed-subject scheme and {allowed, remaining, retryAfter} shape as Supabase's take_rate_limit, with no component install. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: convex/_generated is shipped in the template and committed (rewrite rule 'owned'). Reason: `convex codegen` needs a deployment, so shipping it lets the type check work offline right after install. CI pushes to an anonymous local backend and fails if `git diff convex/_generated` is not empty. Codegen output was confirmed identical across two runs. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: convex.json sets aiFiles.enabled=false. Reason: otherwise `npx convex dev` writes its own blocks into AGENTS.md and CLAUDE.md, which Praxis owns. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: The CI codegen and runtime job uses CONVEX_AGENT_MODE=anonymous (local backend, no account, no secrets). The first push is expected to fail on missing required variables; then throwaway values are set, a real push runs, and /health is called. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: The 'other user' case returns not_found, not forbidden, so a stranger cannot learn that an id exists (the same effect as RLS hiding rows). — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: Error envelope codes and statuses: bad_request 400, validation_failed 422, unauthenticated 401, forbidden 403, not_found 404, method_not_allowed 405, conflict 409, idempotency_conflict 409, payload_too_large 413, unsupported_media_type 415, rate_limited 429, internal_error 500, config_missing 500, service_unavailable 503. Check against server.express once it lands. Queries carry requestId null because Convex does not expose a request id inside queries; mutations, actions and HTTP routes carry it. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: Vue, Astro and Angular use Convex's official framework-agnostic client (convex/browser), not community packages; no framework is refused. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: Pinned versions (checked with npm view today): convex 1.52.0, convex-test 0.0.76, vitest 5.1.2, vite 8.4.5 (a peer of vitest 5), @edge-runtime/vm 5.0.0, @convex-dev/eslint-plugin 6.0.1, eslint 10.17.0, @eslint/js 10.0.1, typescript-eslint 8.76.0, globals 17.15.0, @types/node 26.6.12. TypeScript is 6.0.3 rather than 7.1.2 because typescript-eslint 8.76 requires <6.1.0. @typescript-eslint/{parser,types,utils} are overridden to 8.76.0 to clear a moderate minimatch advisory pulled in by the Convex ESLint plugin. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] 2026-12-21: Pinned actions: checkout 3d3c42e5 (v7.0.1), setup-node 8fccf151 (v7.2.0), gitleaks-action ff98106e (v2.3.9), setup-bun 0c5077e5 (v2.2.0). — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] The rule detects the database in two layers. The syntactic layer reports every `.db` member and every `db` destructuring key in convex/ outside the allowed files, whatever the object is called; it does not try to recognise which identifiers are contexts. The type-based layer catches values reached another way. I preferred some false positives (an unrelated object with a `db` property in a transport file) to missing a real database access. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] Reporting once: the type-based layer skips values derived from something that is already a database (member of a db, await of a db), and the syntactic forms are reported where they are written. Each access gets one error. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] Database types are matched by name (`Generic` or `Base` + `Database` + `Reader` or `Writer`, optionally `WithTable`) against the type's symbol or alias. Union and intersection types are searched, so `ctx[keyof ctx]` counts as a database access. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [convex] Spec note for section 3.2: 'ctx.db only in handler.ts' should read 'the database (ctx.db, a destructured { db }, or any database-typed value) only in handler.ts'. — wave 1, branch `feat/p2-serverless-convex`.
- 2026-12-21 — [foundation] 2026-12-21: Django's foundation packages live inside `core/` (core/config.py, core/platform/, core/http/), not as top-level `platform/` and `http/` packages. Top-level packages with those names would shadow Python's standard-library `http` and `platform` modules, which Django itself imports (e.g. `from http import HTTPStatus`). — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Route mounting belongs to the composition root on every stack. Express src/http/router.ts is classified in the `root` layer even though it lives in http/, so rule 3 (http never imports modules) still holds. Gin registers routes in cmd/api/routes.go; Django in config/urls.py. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: The `modules` layer may import `http` as well as config, platform and other modules' public entries. Spec 5.2 puts feature errors under the AppError of http/errors.ts and per-route middleware such as authorize in http; the 10.1 sketch left http out. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: A file belongs to the first layer whose globs match it; layer order in the record is significant. Generated configs exclude earlier overlapping layers from each rule. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: The record extends the 10.1 sketch. Additions: $schema, praxisVersion, architecture, stack|platform, language, packageManager, root (backend folder; every path is relative to it so tools run there), frontend, per-layer description and generators, moduleRules {layer, root, exclude, publicEntry, publicFiles, internal, flow, dataAccess, tests}, envAccess, tests, sources, folderNotes and enforcement {tool, packages, config, command}. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Test files (record.tests globs) are exempt from the layer rules and the environment rule in every generated config and check. A test may reach into another module for fixtures. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Folder notes are named README.md (FOLDER_NOTE_FILE): server stacks in modules/, platform/ and http/; Supabase in migrations/, functions/ and functions/_shared/; Convex in convex/ and convex/_shared/. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Enforcement tool pins, checked on 2026-12-21: dependency-cruiser 18.9.1, import-linter 2.18, go-arch-lint v1.19.3, @convex-dev/eslint-plugin 6.0.1 (its recommended config plus require-args-validator, require-access-control and no-filter-in-query as errors). Supabase is enforced by doctor --architecture, supabase db lint, pgTAP and the deno checks. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Django's per-feature public entry is enforced with import-linter `protected` contracts (modules.<f>.* importable only by modules.<f>, the composition root and core tooling; api.py and the tests packages are ignored). Wildcard `forbidden` contracts were tested and cannot tell a feature's own imports from another feature's. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Commands in the record: `<pm> run <script>` for Node backends, pdm/go commands for Django and Gin, prefixed `cd backend &&` in full-stack projects. verify is always `npx praxiflow@<version> verify` from the repository root. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: The `job` generator appears in the record only when background-jobs or scheduled-jobs is selected (only scheduled-jobs on Supabase). — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Findings carry a `severity` (error|warning) beyond spec 10.3's { file, line, rule, message, fix }, and `line` is null when the finding concerns a whole file or a missing one. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] 2026-12-21: Glob-to-regex translation avoids nested quantifiers, because dependency-cruiser refuses rules it judges unsafe. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [foundation] The service-role pattern is case-insensitive and finds the key inside any identifier. Missing a leaked key costs far more than a false positive, so the check leans toward reporting. — wave 1, branch `feat/p2-foundation-lib`.
- 2026-12-21 — [cliplatform] 2026-12-21: `verify --json` prints exactly `{ok, steps}`. The format version lives in the schema's title and `$comment` (format version 1), not in the output. When verify cannot run, it prints the existing error document `{ok:false, error:{code, message}}`, and the schema accepts both shapes (oneOf). Reason: the spec fixes the output shape, and every --json command already reports errors this way. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: A finding inside a step that passed is a note and does not change the exit code; only a failing step gives exit 1. Stub steps use this to say a check is 'not available for <stack> yet'. Reason: lets later slices add checks without breaking runs that pass today. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: Verify picks each check's command from praxis.architecture.json `commands.<purpose>` first, then a package.json script, then the stack's CI default. Migrate and seed run only when the record names them. Reason: the record is the single source the spec asks for, and 1.x projects still work without one. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: The runtime phase runs only when every static and test step passed. It uses its own Compose project, `praxis-verify-<name>`, and tears down (down --volumes --remove-orphans) whatever happened, including on Ctrl-C. Reason: no wasted Compose builds on broken code, and verify never touches the person's own running stack. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: Required tools are checked per the project's config before any step runs, including tools that stub steps will need. Docker is required only when a Compose file exists, and not with --fast. Reason: one exit-3 error up front instead of half a run. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: Exit-code mapping. A missing praxis.config.json is a usage error (2), because the fix is where the command runs or `--project`. An existing destination is a composition error (4), because it is a conflict and nothing is written. SIGTERM still exits 143 and SIGHUP 129 (shell convention); 130 is Ctrl-C. — wave 1, branch `feat/p2-cli-platform`.
- 2026-12-21 — [cliplatform] 2026-12-21: The cold-start budget stays at the spec's 300 ms. The measured median was 41 ms, so more lazy-loading was not needed. — wave 1, branch `feat/p2-cli-platform`.

- 2026-12-21 — New templates ship with `"status": "staged"` in their manifest: they are tested on their own but `config/transition.ts` does not let them take over from the 1.x folders until a later slice wires them in and removes the flag — merging wave 1 showed that the folder-name takeover switched Express to `server.express` before its database, deployment and agent-file wiring existed (about 330 failing tests) — wave 1 integration on `feat/praxis-2`.

- 2026-12-22 — [switch] 2026-12-22: backend.express is deleted, together with database.postgres, database.mongo and cache.memcached. Reason: doctor, diff and add always compose the running templates (lifecycle/project.ts composeFoundation never reads templates for a recorded version), so a frozen 1.x folder would serve no command. 1.x IDs stay readable as aliases. doctor still checks known defects for the modules a project was written with (the record's modules, or a 1.x record's backend choices), so F1 is still found in 1.x Express projects. On a 1.x layout (src/lib/env.*) doctor warns once (express-layout-1x), and --fix applies known fixes only, never adding server.express files. Tests: doctor.test.ts and fingerprints.test.ts. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: JWT auth and redis-cache keep their 1.x folder names on Express (auth.self-hosted serves auth.jwt, cache.redis serves capability.redis-cache), as auth.clerk and auth.supabase already do. Reason: Gin and Django AGENTS.md list auth.self-hosted among the modules that patch their openapi anchors, so renaming the folder would change Django/Gin output. Rename in phase 3, when their agent files are regenerated. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Resolution precedence: a PENDING entry that names the exact module on a backend wins over the module's own folder; a family entry such as capability.* does not. This lets foundation.core ship a folder for Express while it is skipped on none, django and gin. A serverless slice must delete its PENDING entry when it goes live. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Frontend modules compose right after the workspace on every stack. server.express, auth.clerk and auth.supabase write and patch files the frontend module writes. The recorded module IDs keep the 2.0 order. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Express Compose is written by server.express itself and is always present (spec 4.1 says 'Compose (always)'; spec 5.4 makes local run part of the baseline). infra.compose composes nothing extra on Express until the language-neutral templates (7.4). deployment.docker on Express adds only the frontend image and service. Compose anchors reuse the Pro names: services, api-environment, api-dependencies. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Migrations run in a one-shot Compose migrate service built from the image's migrate target. The API depends on it with condition service_completed_successfully, and `up --wait` accepts it. The API runs the production image (NODE_ENV=production) in Compose. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Typed capability config uses two new anchors in src/config/index.ts, config-shape (the AppConfig field) and config-values (its value), next to config (the zod variables). test/support/env.ts (REQUIRED_TEST_ENV) has a config anchor for test values. Unit, integration and shutdown tests use it, so required capability variables do not break the base tests. doctor now counts anchors by whole name. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Auth routes: POST /api/v1/auth/register and POST /api/v1/auth/login, which get the stricter AUTH_RATE_LIMIT_*, and GET /api/v1/me for all three providers, kept outside /auth so frontends are not throttled. src/http/middleware/auth.ts exports requireAuth(config.auth) and principalOf(response). JWT uses JWT_SIGNING_KEY (spec 5.5) and JWT_TTL_SECONDS (default 604800, as 1.x), HS256 with issuer <project>-api. Clerk keys come from the typed config. Every failure is a 401 'unauthorized' in the error envelope. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: redis-cache uses REDIS_URL (spec 5.5) and REDIS_CONNECT_TIMEOUT_MS on redis 6.4.0. The rate-limit store is a small built-in express-rate-limit Store (an INCR/PEXPIRE Lua script per request) rather than rate-limit-redis, because no Redis command may run before the lifecycle connects the client. The /api/cache demo route is dropped. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: foundation.core: features in the record are the folders under src/modules; capabilities are the resolved set. The decision record date is UTC today (SOURCE_DATE_EPOCH is honoured), and doctor, diff and add read it back from docs/decisions/0001-architecture.md, so a foundation composed on another day stays identical. Determinism holds within a day. Reasons come from the v4 config. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Express stack descriptor anchors now match the template: server.ts imports, config, platform, middleware, shutdown, startup; config/index.ts config-shape, config, config-values; test/support/env.ts config. app.ts has no anchors. src/generated/** (the Prisma client) is excluded from the sources, is not followed by dependency-cruiser, and counts as data access. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: {{praxisVersion}} is the version the record names: the running CLI on create, the writing version for doctor, diff and add. New token apiClientDirectory: lib/api-client for Next, src/api otherwise. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: Frontend Dockerfiles and Compose services take the frontend's NEXT_PUBLIC_*, VITE_* and PUBLIC_* keys from its .env.example as build args (a composer post-step, like the Railway/Render variables). Without this a Clerk Next.js frontend image cannot build. render.yaml leaves NODE_ENV out of envVars because its start command sets it. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [switch] 2026-12-22: gitleaks-node20 module-changelog entry for pro.django and pro.gin: affectedThrough 1.4.6, a one-line patch repair with no sha256 (ci.yml varies per project). doctor --fix applies it when the fingerprint shows the file unedited, or with --force. — wave 2, branch `feat/p2-express-switchover`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] The generators read the layout from praxis.architecture.json: moduleRules.root, contracts.openapi/database/migrations, the file whose anchors include 'routes', and the layer folders. A project without the record is refused with not_available (exit 2), and so is any backend other than Express, with a message naming the phase that brings it. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Exit codes. usage, project_not_found, not_available and capability_missing exit 2. missing_tools (the project's Prisma CLI is not installed) exits 3. conflict and missing_anchor exit 4 (a second run is a conflict). setup_failed exits 5: the files were written but `prisma generate` failed. The generator command prints its own refusal (to stderr, or as the JSON error document {ok:false,error:{code,message,exitCode}}), so --json always prints exactly one document. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Migration folder naming. The folder is <YYYYMMDD>000000 for today's UTC date (SOURCE_DATE_EPOCH honoured), or the newest existing migration plus one second when that is later. Folders therefore sort in generation order. A resource's migration is named create_<feature>, and each migration name can be used only once. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] The resource migration is the output of `prisma migrate diff --from-schema <before> --to-schema <after> --script`, run with the project's own Prisma CLI; it needs no database. `prisma generate` runs after writing so the type check passes immediately. --dry-run runs neither, and says so in a note. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Module routers are mounted without a path (router.use(createOrdersRouter(deps))), and routes.ts declares full paths (/orders, /orders/:id), as the auth module does. Mounting at '/orders' would register the collection as '/orders/', which the contract test's exact-path rule rejects. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Resource model. id is String @id @default(uuid()) @db.Uuid. createdAt and updatedAt are Timestamptz(3), with @@index([createdAt, id]) for pagination. The cursor is base64url of {createdAt, id}, newest first, fetching limit+1 rows. Columns are snake_case via @map, and the table name is the feature name. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Reference fields. A ref(<resource>) field must end in Id. The relation is named <Model><Relation> with onDelete Restrict. The back-relation is <pluralCamel> (or <pluralCamel>As<Relation> when the same target is referenced twice) and becomes the target model's last field. ref resolves by table name, or by model name (so ref(users) works with the auth module's User). A required self-reference is refused, because the first row could never be created. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Repositories return a WriteRefusal union ('not_found' | 'missing_reference' | 'referenced') instead of throwing. P2025 becomes not_found; P2003 becomes missing_reference on a write and referenced on a delete. The service maps these to <singular>_not_found (404), reference_not_found (422) and <singular>_in_use (409). This keeps repository.ts data-only. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Generated modules carry anchors: @praxis:imports (routes, service, repository), @praxis:endpoints (in routes.ts, above the CRUD routes, so fixed paths such as /orders/stats are matched before /:id), @praxis:service, @praxis:schemas and @praxis:exports (index.ts). endpoint and job only wire into modules that have these anchors; a hand-written module (auth) is refused with missing_anchor, listing what is missing. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Endpoints. The operation name is the method plus each path segment in PascalCase, with parameters as By<Param> (POST /orders/{id}/cancel becomes postOrdersByIdCancel). Path params are validated as strings of 1 to 200 characters, the body as strictObject({}), and the placeholder response is {ok: true}. A method on an existing path is added under that path item, reusing its path-level parameters. The same path with different parameter names is a conflict. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Test layout. Each resource gets <feature>.test.ts beside the module (unit project, in-memory Prisma delegate, no database) and test/integration/<feature>.test.ts against PostgreSQL. The integration test creates the referenced rows first, from the target models' required columns (recursing through foreign keys), and deletes the rows it created. When the referenced resource is generated, it also checks the 409 <singular>_in_use. Endpoint tests are <operation-kebab>.test.ts; job tests are <job-kebab>.job.test.ts. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Agent files. AGENTS.md, ARCHITECTURE.md, CLAUDE.md and the folder notes are re-rendered with the foundation renderers only while they are byte-identical to the rendering of the old record; an edited one is left alone, with a note pointing to sync. Decision records are not touched, because adding a feature is not an architecture change. praxis.fingerprints.json is not updated either: generated code is the project's own code, so doctor lists the touched foundation files as files-edited (info only). — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Job contract that phase 2's background-jobs and scheduled-jobs must provide. src/jobs/worker.ts has @praxis:imports and an object map with @praxis:jobs, which receives '"<module>.<job>": <module>Jobs.<job>,'. src/jobs/scheduler.ts has @praxis:imports and a list with @praxis:schedules, which receives '{ name, cron, run }'. A module's jobs.ts exports <module>Jobs with handlers of type (payload: unknown, context: JobContext) => Promise<void>, where JobContext is { logger }. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] Output schemas are registered as add-resource, add-endpoint, add-job and add-migration under `praxiflow schema --output`. As with verify, the format version (1) is in the schema's title and $comment, not in the output. The MCP tools return the same documents; a refusal is isError with that error document. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] 2026-12-22 — [generators] The template's own test-only routes moved under /api/v1/_test/. Generated paths never contain an underscore, so a resource such as orders cannot collide with them. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] The foundation that add, doctor and diff compose takes its features from the project's own praxis.architecture.json (`features`). It does not scan the project's src/modules folders, because a folder someone created by hand would then make an untouched record look edited. These features are joined with the feature folders the templates write into staging (auth). With no readable record, behaviour is unchanged: only the template folders are used. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [generators] Feature names in the record that fail the record's FEATURE_NAME pattern are dropped, not thrown on, so a hand-edited record does not crash add, doctor or diff. FEATURE_NAME is now exported from cli/src/foundation/record.ts for this. — wave 2, branch `feat/p2-generators-express`.
- 2026-12-22 — [verify] 2026-12-22: verify reads `docker compose config --format json` and never edits the project's Compose file. It adds an override in a temporary folder outside the project that resets every published port to a free loopback port (`ports: !override`, needs Compose 2.24.4 or later). The override also gives a random 48-hex value to each secret-named key (*_SECRET, *_SECRET_KEY, *_SIGNING_KEY, *_PRIVATE_KEY) that .env.example leaves empty and the resolved config (which includes the person's .env) does not set. So a fresh project runs with no .env, and the person's own secrets are never written out. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: Integration tests use verify's own PostgreSQL: the Compose postgres service in project praxis-verify-<name>-tests, migrated with the project's migrate command, then removed. PRAXIS_VERIFY_DATABASE_URL, or DATABASE_URL when CI=true (the generated CI's service), replaces it. A local DATABASE_URL is never used, because it usually points at the person's development database and the tests write to it. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: Docker is now required for the tests phase too, unless a database URL is given (this extends wave 1's 'Docker only when a Compose file exists, and not with --fast'). Tool requirements for the same tool are merged, and the exit-3 message offers 'set PRAXIS_VERIFY_DATABASE_URL ... and pass --fast' only when that avoids every use of Docker. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: A docker binary whose daemon does not answer (`docker info` fails) is an environment error with exit code 3, the same as a missing tool. The check runs only when findExecutable is the real PATH lookup. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: Runtime migrations run through the Compose file's one-shot `migrate` service (`compose run --rm migrate`) when it exists; otherwise the record's or script's migrate command runs on the host, with DATABASE_URL pointing at the stack's published PostgreSQL. Seed runs when the record names it or a seed or db:seed script exists. Never db:migrate, which is Prisma's `migrate dev`. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: Teardown is `down --volumes --remove-orphans --rmi local`, so verify leaves no images behind. The build cache keeps rebuilds quick. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: The capability spec format (7.2) does not exist yet, so verify ships a small in-package probe registry (cli/src/verify/probes.ts) with jwt-auth on Express. It registers a user, uses the token on /me, and expects 401 for no token, a forged signature and a wrong password. Capabilities without a probe for the stack are a passing note. Phase 2 should replace the registry with the language-neutral specs. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: The OpenAPI-to-router check lives in cli/src/lifecycle/architecture.ts, not in foundation/checks.ts, because it reads Express source. It is a static reader: `.get/.post/...("path" | CONST | OBJ.key, ...)` calls in src/http/ and in modules that src/http/router.ts imports from index.ts and mounts with router.use(["/prefix",] createXRouter(...)), under the prefix that src/app.ts mounts createApiRouter at. A module with routes that is never mounted is the error `module-not-mounted`. Django and Gin get their own readers in phase 3. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: doctor --architecture adds its findings to doctor's report with code `architecture` and new `line` and `rule` fields. A missing record is an info finding (1.x projects); an unreadable one is an error. In verify it is its own step, static.doctor-architecture: errors fail the step and warnings are notes. Findings carry rule `architecture/<rule>`. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: The OpenAPI contract test runs as its own static step (static.contract: commands.contract, else a test:contract script, else `vitest run test/contract` on Express), even though the unit tests also run it, so a contract break is named as one. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: In full-stack Node projects verify falls back to backend/package.json scripts (test:integration, migrate, seed) when the root has none, shown as `cd backend && npm run <script>`. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: VerifyProjectNotFoundError extends UsageError, so `verify --json` and the MCP tool report code `usage` (exit 2), as verify.schema.json already says. It was `error` before. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: The MCP `verify` tool returns exactly formatJson(report), or errorDocument(error), the same as the CLI; a test compares the two. Its annotations are readOnlyHint false, destructiveHint false, idempotentHint true, because it starts and removes containers. The `doctor` MCP tool gained `architecture`. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: The CI step guards on both `npm view praxiflow@<v>` and `npx praxiflow@<v> verify --help`. Without the second guard, projects generated by dev builds (praxisVersion 1.4.6, which is on npm but has no verify) would fail CI. — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [verify] 2026-12-22: Format check stays a note on Express, because server.express ships no formatter (see open issues). — wave 2, branch `feat/p2-verify-express`.
- 2026-12-22 — [context] praxis.architecture.json is the source for sync. Sync only refreshes `features` from the feature folders and keeps all other record content, including hand edits. It does not refresh `capabilities` from praxis.config.json, because add keeps those current. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] A stale agent file is one sync would write without --force. doctor reports it as an error, so CI fails on it. An agent file that differs but was edited by hand is an info note, so a hand-edited AGENTS.md never fails CI. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Edit detection checks the recorded fingerprint first, then equality with what the pre-sync record renders, so it works without fingerprints. A deleted file that has a fingerprint counts as an edit (skip). A missing file with no fingerprint entry is created. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] When fingerprints are valid, sync records the hashes of the files it writes and the new digest in praxis.config.json. A record the person had edited keeps its old fingerprint, so doctor still lists it as edited. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] composeFoundation, which doctor, diff and add use, takes features from the union of the composed modules' feature folders and the project's own folders. This makes their foundation match sync output and lets add carry template-supplied features such as auth. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] doctor never reports a sync-managed file as upgrade-available: those files are written from the record, and the stale check covers them. doctor skips the agent-file check on a 1.x Express layout. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Feature folder names must match ^[a-z][a-z0-9_]*$. Other folders are reported as `ignored`, with a note, instead of breaking the record. Dot and underscore folders are silently skipped. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Exit codes: a project without praxis.architecture.json (sync, explain) gives 2 (`no_architecture_record`); explain with a path outside the project gives 2; an invalid record gives 1 (`invalid_architecture_record`); outside a project gives 2 (`project_not_found`). status always exits 0 because it is a view; doctor is the check that fails. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Bare `praxiflow` inside a project, TTY or not, shows the status view. Outside a project the builder behaves as before. `praxiflow create` still creates anywhere. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Relative paths in explain: the CLI resolves against the current folder and finds the project from the path's folder (or --project). The MCP tool resolves against `project`, which matches the CLI with --project. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] The --json outputs of sync, explain and status carry `ok` and `schemaVersion` 1. Their schemas are in cli/schema/{sync,explain,status}.schema.json and are printed by `praxiflow schema --output <name>`. MCP returns identical documents, errors included. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] The status upgrade check compares only the running version with writtenBy, with no network call. Until `upgrade` exists it suggests `praxiflow diff`; a project written by a newer Praxis gets `npx praxiflow@<that version>`. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] Sync does not write Django's toml-section enforcement (pyproject.toml); it handles whole-file enforcement configs only. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] praxis.architecture.json: `root` and `frontend` (when not null) must be relative POSIX paths inside the project. They are validated with the same refinement as layer paths, folder notes and the enforcement config, and an empty root means the project root. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] sync checks paths twice: the schema rejects them, then planSync's insideProject resolves the backend root, the modules folder and each file it would write against the project root. A failure raises ArchitectureInputError and nothing is written. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [context] buildArchitectureRecord throws ArchitectureInputError for a root or frontend outside the project, so the generator can never write such a record. — wave 2, branch `feat/p2-sync-explain-status`.
- 2026-12-22 — [builder] 2026-12-22 — The builder's prompts are drawn on @clack/core 0.5.0 (an exact direct dependency, already installed by @clack/prompts 0.11) instead of upgrading to @clack/prompts 1.x. Reason: 0.11 cannot show disabled options or take injectable streams, and an upgrade would change every existing Clack call. — branch feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — Availability in the builder comes from resolveTemplate, so it matches what generation would do. Checking pendingEntry alone would be wrong: capability.redis-cache on Express is served by a TRANSITION row even though the capability.* family is pending. Each pending option is shown disabled as 'Not available yet: <PENDING reason>.' — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — How the state machine picks the next question: the first step that applies and either has no answer or has an answer whose screen now shows it disabled or missing. The same rule re-asks the project name as soon as an answer brings in a rule it breaks (npm, Compose, Python, Kubernetes, Terraform). Answers to steps that stop applying are kept and come back when the step applies again. Auth, auth options and capabilities share one answer across server and serverless, so a still-valid capability (sentry) carries over. — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — Question order inside the spec 4.1 groups: on the frontend, framework comes before language. JavaScript is then disabled for Angular, which replaces the 1.x reselect loop. Backend and frontend deploy targets are separate checklists, matching the two v4 deployment lists. Docker is pre-ticked on both sides and Design defaults to the starter page (a hero opens the gallery), so Enter alone never opens a browser. — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — Steps whose options are all disabled (Express auth options, Django/Gin deploy targets) are still shown. Every option appears with its reason and Enter submits none, as spec 11.2 asks ('shown disabled with their reason rather than offered'). — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — Plan screen contents. The tree is drawn from a dry composition (planProject), three folder levels deep. A folder holding only one folder is collapsed into one line, and root files are summarised on the last line. Each module's reason names its direct parent in the resolved set, not the answer at the end of the chain. database.postgres and infra.compose say 'on every server backend'. foundation.core says 'AGENTS.md, ARCHITECTURE.md and CLAUDE.md' where PENDING skips it (frontend-only, Django, Gin). — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — Plan output in each mode. --dry-run without --json prints the plan in place of the full file list. A builder run with --dry-run does not print the plan a second time. --quick, answer flags and --config keep the short 'Creating' summary rather than paying for a dry composition. — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — How 'TTY and non-TTY' (spec 11.4) is covered. The builder only runs at a terminal: its screens are snapshotted as a terminal draws them, and its non-TTY counterpart is the exit-2 usage error, which is snapshotted. The plan and the create command's success and failure output are snapshotted in both modes. TTY output comes from a real pty, played onto a small screen emulator (tests/helpers/screen.ts). Durations, file counts, the Praxis version and the installed package-manager version are masked. — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] 2026-12-22 — The run intro says 'Praxis <version>' (F4), and the quick summary says 'JWT auth' and 'Redis caching'. — feat/p2-builder-plan. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] In a full-stack server project, Docker is one choice for both sides, made under Backend deploy targets. Reason: the engine keeps a single deployment list. The frontend answer never stores Docker in that case: fromChoice strips it, and answersToRecord adds it back exactly when backendDeploy includes docker (frontendDeployment in workflow/answers.ts). — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] A 'not available yet' reason from the transition table on frontend Docker takes priority over the shared-Docker lock or reason. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [builder] Changing the backend deploy targets from the plan updates the frontend's Docker without asking the frontend question again. — wave 2, branch `feat/p2-builder-plan`.
- 2026-12-22 — [serverless] 2026-12-22: The engine view of a serverless record is a 1.x Flow-shaped view with a `serverless` field holding the version 4 backend. The field is used only by the engine view (schemaVersion 3) and never written to a file; normalize.ts turns it back into the version 4 backend. Reason: the composer, agent files and lifecycle all read the engine view, so most of the code works unchanged. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: In a serverless full-stack project, workspace.fullstack composes nothing extra; serverless.convex and serverless.supabase write the root themselves (package.json with workspaces ["frontend"], README, .gitignore, pnpm-workspace.yaml). Reason: base.workspace's scripts and workspaces assume an Express backend/. Spec 8.1 puts convex/ and supabase/ at the root, so the record has root "" and frontend "frontend". — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: Serverless full-stack root scripts use plain names per patterns 1.8/3.8. dev, test and lint run both sides via dev|lint|test:frontend and dev|lint|test:<platform>, build builds the frontend, and verify is npx praxiflow@<v> verify (verify:<platform> runs the platform's own script). This replaces the wave-1 supabase:* and convex:* prefixed names. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: A serverless full-stack project has two workflows. ci.yml (named Frontend) runs the frontend's scripts with path filters; it replaces the frontend module's own ci.yml through a replace overlay, because that file would run the root test, which needs the platform stack. convex.yml or supabase.yml runs the backend, doctor and the deploy. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: Still PENDING with reasons on convex/supabase: auth.clerk (the Clerk session must be wired into each frontend's platform client), auth.social, auth.fine-grained, capability.* (no serverless implementation yet; spec 7.1 says a capability must change the project), and deployment.docker (no frontend image without a backend/ workspace; phase 5). Vercel and Netlify compose. Railway and Render are refused in normalize with the reason that a serverless backend is deployed by its platform. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: foundation.core's folder notes replace the templates' own convex/ and supabase/ README files, since the record is their source. Supabase's functions/deno.json excludes **/*.md from deno fmt so Praxis-written notes do not fail fmt --check. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: Convex's eslint.config.mjs imports the record-generated eslint.architecture.mjs (it passes on the template and catches ctx.db in actions). foundation.core adds lint:architecture = 'eslint convex tests' on Convex so verify's architecture step runs it. Supabase gets no such script: its checks stay doctor --architecture, db lint and pgTAP. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: doctor's anchor check ignores the @praxis:auth and @praxis:public markers. They annotate the code below them, appear once per function, and nothing is wired in at them. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: Package script contributions in manifests now get the template token replacement ({{packageManager}}, {{praxisVersion}}). Dependencies are left as written. — wave 2, branch `feat/p2-serverless-composition`.
- 2026-12-22 — [serverless] 2026-12-22: The serverless features in the record are the Convex feature folders and Supabase function folders whose names fit the feature-name pattern. webhook-example stays a function folder only and is left out of the features list. — wave 2, branch `feat/p2-serverless-composition`.

- 2026-12-22 — [probes] The grader is a separate private package (eval/grader) with its own lockfile and one exact dependency (yaml 2.9.1). It is not a root workspace, so it shares no node_modules with cli/. The isolation test checks that every bare import resolves inside eval/grader/node_modules, because the root's node_modules/praxiflow links to cli/. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Arm C is edwinhern/express-typescript at 983fa0413659cd921c5754b00f7817903eb91364 (tarball sha256 af950c08...583a6d). It is the most-starred single-template Express+TS starter that is not archived (about 1,250 stars, MIT), and it ships Express 5, helmet, pino, zod, Docker and CI. w3tecch is stale since 2023, microsoft/TypeScript-Node-Starter was not found through the GitHub API, and ljlm0402 is a multi-template generator. Caveat: its last master commit is from 2026-03-25; Renovate PRs are still opened. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Arm B adds --deploy docker to the equivalent 1.4.6 answers, because 2.0 always ships a Dockerfile and Compose. Without the flag, 1.4.6 writes no Dockerfile and would fail check 1 for an unrelated reason. B was installed from the npm registry tarball: on this machine npx praxiflow@1.4.6 runs the globally linked checkout, whose version also reads 1.4.6. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Password KDF thresholds follow the OWASP Password Storage Cheat Sheet: Argon2id, scrypt, bcrypt with cost at least 10, PBKDF2-SHA256 with at least 600,000 iterations. They are judged from the hash stored after a real sign-up whenever the adapter names a register route. bcrypt passes, with a note that OWASP lists it for legacy systems. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Security headers (nosniff, frame denial, strict Referrer-Policy, HSTS) are graded on a routed API response, not the live endpoint, because spec 5.4 mounts health before the middleware. The live endpoint's headers are recorded. This rule changed during calibration (it flipped A from fail to pass) and is disclosed in the results doc. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] gitleaks is graded with its default rules, with the project's .gitleaks.toml and .gitleaksignore removed. A second scan with the project's config is recorded but not graded. Both scans use relative paths, so path allowlists match the way they do in CI. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] CI is emulated locally. Each job runs in a fresh repository copy inside its container image, or a pinned node:<major>.x-trixie image matching setup-node (default 24), with services sharing the network namespace so localhost works. `if:` conditions on env and job status are evaluated. Plain `docker ...` steps run on the host. Actions run only through stand-ins named in the adapter. Steps that need secrets, the GitHub context or praxiflow are recorded as not run. GitHub semantics are kept: after a failed step, the rest are skipped. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Check 4 sends the body of a JSON POST in 8 chunks 500 ms apart, with SIGTERM via docker kill after the first chunk. It passes only if the whole body is sent, the app answers below 500, and the container exits 0 within 45 s. Check 10 requires exactly 413 for an 8 MiB body, so a limit surfaced as 500 (arm B) fails. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [probes] Results JSON files are committed next to the write-up in docs/superpowers/results/phase-1-probes/. Generated secrets and DATABASE_URL values are never written to them, and gitleaks runs with --redact. — wave 3, branch `feat/p2-phase1-probes`.
- 2026-12-22 — [capspec] Spec format: one JSON file per capability in cli/scripts/runtime/capabilities/specs/<id>.json. Keys: capability, title, context (host/compose/static), services, composeServices, composeOverrides, processes, env, order, values and probes. The README in that folder is the definition, and validateSpec in src/verify/capabilitySpecs.ts enforces it. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] One engine (src/verify/capabilitySpecs.ts) is shared by the harness runner and `praxiflow verify`. The build bundles the specs into a single file, dist/capability-specs.json: the package ships no scripts/, and one file instead of 29 keeps the package inside its entry budget of 1,250. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] Per-stack `values` hold Django's and Gin's 1.x paths, with the shared /api/v1 convention as the default. `stacks` limits a probe to the stacks that reach a behaviour a particular way. `pending: {stack: reason}` reports a probe as pending on that stack, never as failed. Express jwt-auth refresh rotation and revocation are pending until the Express jwt-auth slice. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] Program-probe contract: the program exits 0 and prints `PRAXIS_PROBE <json>`. Programs are named after what they do (issue-token-pair, sentry-error) so specs can share them. Express programs run as `npm run --silent praxis:probe -- <name>`. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] Static specs (kubernetes, terraform, autoscaling, high-availability, cloud-secrets, edge-protection, database-resilience, disaster-recovery) run through `infra.mjs --specs`, not in the verify.mjs host targets, because only the infra job has kubeconform, Checkov and tflint. Each infra check runs once per project. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] Compose specs (nginx, opentelemetry, elk, synthetic-monitoring, load-testing) run in new compose-pro-{go,django}-operations targets, extended tier. With `composeUp: "specs"` they start only the API and the services the specs name, so Kibana is not started. The harness reads Compose files with `--profile "*"` so tool services such as load-test can be run. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] compliance-audit: on Django and Gin the audit sink is the structured log, so the spec reads "a mutation writes an audit row" as one JSON log line that satisfies ops/compliance/audit-event.schema.json. If Express adds an audit_events table (7.3), it must still emit that log event, or add a sql probe. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] sentry: the harness runs a fake DSN receiver container (node:24.24.0-alpine with an inline script that records decompressed envelopes). The probe serves a failing handler through the project's own middleware and SDK setup, sending a bearer token and a cookie, and asserts that the event arrives without either. On Gin the program calls sentry.Init with the options cmd/api/main.go uses. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] opentelemetry: the harness turns the project's collector debug exporter to detailed verbosity (composeOverrides) and asserts on the collector's log: the request path and `service.name: Str(<project>)`. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] elk: the harness runs the API with the json-file log driver, because the project's Filebeat only reads *-json.log. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] nginx accepts a security header that both the API and nginx send arriving twice with the same value, and treats the last Referrer-Policy token as the one that applies (browser behaviour). — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] redis-cache spec (all stacks): ready while Redis runs, 503 while it is stopped with live staying 200, ready again once it is back. To support this, harness containers no longer use --rm; stop() still removes them. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] Every spec env key must be listed in the generated .env.example for both stacks; a test enforces this. Harness containers and Compose projects take a PRAXIS_RUNTIME_LABEL prefix. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] verify's HttpRequest no longer follows redirects by default and returns lower-cased headers. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] transition.ts: the Express `capability.*` family entry is replaced by 23 explicit one-line entries sharing one reason constant (the original text). Because an entry that names the module wins, a capability folder cannot take over until its slice deletes its line. redis-cache has no entry. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] A spec can save a JWT's signing input with the `jwtSigningInput:<path>` save source. It returns `<header>.<payload>` of a three-segment JWT and undefined for anything else, so a probe that uses a non-JWT value fails instead of passing by accident. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] jwt-auth adds a `tamperedPath` value: /api/v1/me by default, /api/v1/auth/me on Gin, /api/schema/ on Django. This lets one `me-tampered-signature` probe run on all three stacks. It sits after me-forged, where every stack already has its access token saved. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [capspec] The `me-forged` and `api-forged` probes stay, so a malformed token is still checked as a separate case. — wave 3, branch `feat/p2-capability-spec`.
- 2026-12-22 — [infra] The infra.compose, infra.kubernetes and infra.terraform.* folders are named after the 2.0 IDs and are live (not staged). Their TRANSITION rows and the Express PENDING infra.* entry are deleted. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] The stack differences are a parameter table in cli/src/composer/infrastructure.ts (STACK_INFRASTRUCTURE). It feeds tokens that are worked out only when a file uses them, and a missing parameter throws with the stack and parameter named. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Patch `find` strings resolve tokens, so a patch can find a line whose text is a parameter (for example `LOG_LEVEL: {{kubernetesLogLevel}}`). — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Capability and cloud selectors apply on every server stack, Express included. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] The Express engine view carries `backend.server` = {requested, infrastructure}, used only by the view and only when there is more than `cache`. normalize.ts reads it back. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] autoscaling, high-availability, cloud-secrets, edge-protection, database-resilience and disaster-recovery map to [] on Express because they exist only in the infra templates. Django and Gin keep their empty pro.capability folders. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Stack-selected overlays remain only for data or tool choices: Gin's migration SQL ConfigMap, the load-testing tool (Locust on Django, k6 on Gin), and two Gin README notes. pro.core README patches are limited to projectType pro-backend. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Express Compose: a migrate service built from the migrate target, which the API waits on; a Compose healthcheck; env_file; `${API_PORT}`. There is no `name:`, so Express project names keep the npm rules. Django and Gin keep `name:`. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Express Kubernetes: a praxis-migrate image (<registry>/<name>-migrate) running `prisma migrate deploy` as the init container; secrets are database-url plus the auth provider's keys; app-config holds NODE_ENV, PORT, LOG_LEVEL=info and TRUSTED_PROXIES; pods run as uid 65532. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Kubernetes and Terraform overlays use the backend scope: the root for backend-only and Pro projects, backend/ in a full-stack Express workspace. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Express .checkov.yaml is always written from checkov-accepted.json. A new `stacks` field limits CKV_DOCKER_2 to Django and Gin. The docker-compose.yml skip-path applies to backend-only Express, which fixes the CKV_SECRET_4 failure in its CI. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] Django and Gin keep the exact 1.x k8s/README.md secrets sentence as a parameter, so their output is unchanged. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [infra] `praxiflow add pro.kubernetes` and `add pro.terraform.<cloud>` stay as the add IDs for Pro projects. The template-context bundles are renamed infra-compose, infra-kubernetes and infra-terraform-*. — wave 3, branch `feat/p2-infra-neutral`.
- 2026-12-22 — [auth] 2026-12-22 - The Express code for social-auth and fine-grained-auth is added as Express overlays (selector stack "express") inside the existing pro.capability.social-auth and pro.capability.fine-grained-auth folders, not moved to auth.social or auth.fine-grained. A folder named after the module would take over on Django and Gin too, and renaming would change their AGENTS.md module lists. So besides deleting the two Express PENDING entries, the TRANSITION rows for auth.social and auth.fine-grained gained an express entry pointing at those folders; without it the resolver has no folder for Express. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - The Express engine view carries backend.auth.social and fineGrained as server.auth { social, fineGrained } (config/view.ts, legacy.ts), and normalize.ts reads them back. Before this, an Express record lost both before it reached the resolver and the manifest selectors. An Express view without them keeps the 1.x shape. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Social sign-in on Express uses arctic 3.7.0's generic OAuth2Client with provider endpoints as data (GitHub and Google), with PKCE S256 for both. The state and verifier are server-generated and sealed (HMAC-SHA256 with SESSION_SECRET, expiry and provider included) in the praxis_oauth_state cookie: HttpOnly, SameSite=Lax, path /api/v1/auth/social/, Max-Age 600, Secure in production. There is no server-side session store. The cookie is cleared on every callback. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - The Express social callback answers { provider, subject, email } as Gin does. email is the provider's verified primary address or null. It does not create accounts or issue a JWT. Errors: 401 social_sign_in_failed, 404 unknown_provider (unknown provider, or no client ID and secret), 502 provider_unavailable. A GitHub 200 { error } token response counts as a refusal. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Express social config (src/config/social.ts, wired through a new import line and the config, config-shape and config-values anchors): a provider is enabled when its client ID and secret are both set, and only one of the pair names the missing key. SESSION_SECRET is required outside development and must be at least 32 characters whenever it is set; development makes up a random one per process. Production needs at least one provider and an explicit callback URL that is https, or http on localhost, because the local Compose stack runs in production mode. test/support/env.ts sets a GitHub provider with an https callback so the base production-config tests pass. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Fine-grained permissions on Express: one CASL 7.1.4 allow-list policy in src/http/policy.ts, roles ['admin'], admin manages everything, and every signed-in user may read their own UserRole. The guards are in src/http/middleware/authorize.ts, which takes a rolesOf function so the http layer never imports a module. The roles module (src/modules/roles) owns user_roles(user_id, role, created_at) with ON DELETE CASCADE, reads roles on every request rather than putting them in the JWT, and exports createAuthorization(deps) for other modules. Routes: GET /api/v1/admin, GET /api/v1/users/{userId}/roles, PUT and DELETE /api/v1/users/{userId}/roles/{role}. A failure to read roles is a 500, never a pass. The first admin is granted with SQL through prisma db execute, as the README says. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Neither capability registers with the platform lifecycle or adds readiness checks or Compose services. Social sign-in holds no connection, and fine-grained permissions uses the database the readiness check already covers. With Kubernetes, the Express API reads a required session-secret (through expressSecrets, so k8s/README names it) and optional oauth-github-* and oauth-google-* keys (an infra.kubernetes patch with capability social-auth and stack express) from praxis-secrets. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Capability spec engine: a probe that reads a saved value ({s.name}) an unsupported probe would have saved, or that lists such a probe in the new optional `after` key, is reported as unsupported rather than failed (pending when the probe it follows is pending). Without this, praxiflow verify would fail fine-grained-auth on Express, where the SQL grant cannot run. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Spec changes: fine-grained-auth gains Express probes (register, 403 with the envelope, SQL grant of the first admin, admin login, 200, then grant and revoke through the API, each taking effect on the next request). social-auth gains Express probes (state cookie attributes, unknown provider 404, envelope of a refused callback). The example OAuth client secrets are now 32+ characters, because production mode refuses shorter *_SECRET values. - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] 2026-12-22 - Runtime harness: Express targets carry social and fine-grained in the engine view's server.auth. The harness writes the specs' variables into the backend .env. A Compose target can run host specs against its own stack through hostSpecsInCompose, and composeExecutors run SQL probes with docker compose exec postgres psql. New targets: flow-express-auth-capabilities (core), flow-express-social and flow-express-fine-grained (extended), compose-flow-express-auth (extended). - feat/p2-caps-auth — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] The OAuth client for Express social-auth is oauth4webapi 3.8.9 (exact pin) in place of the deprecated arctic 3.7.0. I chose it over openid-client 6.9.1 because openid-client is a wrapper over the same library and adds a dependency layer. — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] The PKCE S256 challenge is computed synchronously with node:crypto, so that OAuthProvider.authorizationUrl stays synchronous and the interface does not change. oauth4webapi does the code exchange and validates the token response. — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] Client authentication differs by provider: client_secret_post at GitHub, because GitHub documents client_id and client_secret as form parameters, and oauth4webapi's form-encoded HTTP Basic could break older GitHub client IDs that contain '.'. Google gets client_secret_basic. — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] Every provider request (token, profile, emails) has an AbortSignal timeout, 10 s by default. Plain http is allowed only when the `endpoints` test override is given, using oauth4webapi.allowInsecureRequests for the token exchange and an explicit https check for the profile and email reads. The generated ESLint config is not type-aware, so the @deprecated JSDoc marker on allowInsecureRequests does not fail lint. — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] The callback state is checked in constant time by the social service before the exchange, so the adapter calls oauth4webapi.validateAuthResponse with skipStateCheck. An ID token in Google's response is still validated by processAuthorizationCodeResponse (issuer https://accounts.google.com, audience, expiry, no nonce). — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [auth] I added cli/scripts/deprecated-npm.mjs as a manual pre-pin check, in place of a network-dependent CLI test. — wave 3, branch `feat/p2-caps-auth`.
- 2026-12-22 — [jobs] 2026-12-22 — The Express jobs capabilities keep their pro.capability.<id> folders: Express overlays and patches are selected by stack "express", Django and Gin entries by proStack. The TRANSITION builder maps Express to the pro.capability folder for every non-infrastructure capability, and the PENDING line still blocks the ones not yet built. Reason: a capability.<id> folder would take over on Django and Gin too and rename modules in their AGENTS.md. Other caps slices can follow the same pattern and only delete their PENDING line. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — Stack descriptors gain capabilityAdditions: anchors, envAccess and commands a capability adds to praxis.architecture.json. On Express: src/jobs/worker.ts (imports, platform, jobs; npm run worker), src/jobs/scheduler.ts (imports, platform, schedules; npm run scheduler), prisma/seed.ts (imports, seed; npm run seed). The worker and scheduler are the composition roots of their own processes, so they read the environment, and ESLint and doctor allow them to. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — background-jobs uses BullMQ 6.9.0 with ioredis 6.2.0 connections the adapter owns: producers fail fast (maxRetriesPerRequest 1, no offline queue), consumers retry (null). The API registers the queue producer with the lifecycle and readiness, and modules get it as deps.queue. ApiDependencies, the server.ts api object and test/support/app.ts are patched by appending after a stable prefix, so other capabilities can add their dependencies the same way. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — Jobs are module-owned (spec 5.2): background-jobs adds src/modules/example (example.process) and email-tasks adds src/modules/notifications (queueEmail and notifications.sendEmail). Both follow the job generator's jobs.ts and index.ts contract. The worker context is { config, db, locks, logger } plus mailer with email-tasks. A module's handler names only what it needs, through its own JobContext. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — scheduled-jobs: the scheduler process registers SCHEDULES as BullMQ job schedulers on <JOBS_QUEUE>-schedules, removes the unlisted ones, and runs each tick itself under the PostgreSQL advisory lock schedule:<name> (SCHEDULER_LOCK_TIMEOUT_MS). A ScheduledJob has a cron (UTC, five fields) or everyMs. Failed ticks are not retried. The example example.tick uses everyMs 300000. The scheduled-jobs spec's entry name became a value: express is example.tick, the default stays example-every-five-minutes. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — email-tasks keeps the shared variable names (SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD, SMTP_USE_TLS, EMAIL_FROM) and adds SMTP_CONNECT_TIMEOUT_MS. SMTP settings are optional in the API config, which never sends email. The worker's mailer (resolveSmtp) requires SMTP_HOST and EMAIL_FROM, verifies the server at start, and refuses credentials without TLS in production. SMTP_USE_TLS defaults to true; the Compose worker sets it to false for Mailpit. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — seed-data on Express: prisma/seed.ts with loadSeedConfig (only DATABASE_URL and SEED_*), idempotent through createMany skipDuplicates and updateMany where the value differs. It writes service_metadata.seed = SEED_METADATA_VALUE (new migration). With JWT auth it also creates an admin account from SEED_ADMIN_* once and never resets it; those variables are listed only with JWT auth. tsconfig.seed.json compiles it to dist/seed, so Compose and Kubernetes run node dist/seed/prisma/seed.js from the distroless API image. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — Express infrastructure row: the worker, scheduler and seed run from the API image with entrypoint /nodejs/bin/node. In Compose the worker and scheduler read .env (composeJobEnvFile), force NODE_ENV=production and have a heartbeat health check (node dist/jobs/<process>.js healthcheck). In Kubernetes they get envFrom app-config, /tmp and every API secret (apiSecrets). The new tokens are empty for Django and Gin, whose output is byte-identical. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [jobs] 2026-12-22 — Runtime harness: Express targets with capabilities (express-*, compose-express-*, compose-fullstack-express-jobs) are generated from a version 4 record (verify.mjs expressRecord and harnessConfig). Express program probes are TypeScript files the harness writes to praxisprobe/ and runs with the project's tsx; the npm praxis:probe script remains a fallback. In Compose mode the host specs run against the project's own stack: programs connect to the published Redis and PostgreSQL, seed runs as docker compose run --rm seed, SQL runs in the postgres container, and the worker and scheduler must exit 0 on SIGTERM. — feat/p2-caps-jobs — wave 3, branch `feat/p2-caps-jobs`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] The five capabilities keep their 1.x folders (pro.capability.<id>), and their Express entries select stack "express". The TRANSITION row now names that folder on Express for every capability not realised only in the infrastructure templates; the capability's PENDING line still refuses it until its slice deletes the line. Reason: an own capability.<id> folder would take over on Django and Gin too, and their AGENTS.md lists every pro.capability.* folder that patches an anchor, so a rename would change their output. Rename in phase 3, as the switchover did for auth.self-hosted and cache.redis. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] The 1.x env entries that selected only by capability (object-storage, search, realtime, kafka) now also select projectType pro-backend. Without this, a root-scope env entry replaced the whole Express .env.example. Django and Gin are byte-identical. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] Kafka client: @platformatic/kafka 2.23.0, not KafkaJS or Confluent's client. KafkaJS has had no release since 2.2.4 in February 2023. @confluentinc/kafka-javascript 1.11.1 is maintained but is a native librdkafka addon: its install script downloads a prebuilt binary outside the lockfile's integrity check, needs install scripts allowed, and ties the distroless image to glibc builds. @platformatic/kafka is maintained (weekly releases), pure TypeScript and Apache-2.0. Spec 7.3 lists starting points, not decisions. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] @platformatic/kafka loads its protocol codecs with require() of its own ES modules. tsx's CommonJS hook loads those a second time ('Receiver must be an instance of class DynamicBuffer'). With kafka, the dev script becomes `node --watch --import tsx/esm src/server.ts`, the shutdown test spawns `--import tsx/esm`, and the harness runs Express programs with tsx/esm. The built server is unaffected. Changing server.express itself to tsx/esm for every project would remove this patch. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] Capability config with cross-field or production guards lives in src/config/<name>.ts, imported by src/config/index.ts through a patch after `import { z } from "zod";`. Its read function takes a `fail(key, detail)` callback that throws ConfigError, which avoids an import cycle. Env names: S3_PRESIGN_TTL_SECONDS (default 900, max 604800), S3_REQUEST_TIMEOUT_MS (10000), ELASTICSEARCH_API_KEY, ELASTICSEARCH_REQUEST_TIMEOUT_MS (5000), KAFKA_CLIENT_ID (the project name), KAFKA_TIMEOUT_MS (10000). Production refuses: S3 access key and secret not set together; Elasticsearch credentials over http; SASL credentials without KAFKA_TLS=true; WEBSOCKET_ORIGINS='*'. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] WEBSOCKET_ORIGINS on Express uses Go's host-pattern format: patterns are matched like path.Match against the Origin's host, case-insensitively; the API's own host is always allowed; a request with no Origin is let in. Empty means same host only. Backend-only .env.example has WEBSOCKET_ORIGINS= and full-stack names the frontend's dev origin. Rooms, the 4096-byte limit, close codes 1003/1009 and the Redis channel room.<room> match Go. Upgrade refusals use the error envelope (400 invalid_room, 403 forbidden, 404, 503 while shutting down). A plain GET is an Express route answering 426 upgrade_required, so it appears in OpenAPI and the contract test (which drops /ws/v1/rooms/{room} from its /api/v1 path rule). — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] Realtime shutdown: the startup anchor unshifts a 'realtime' shutdown step that closes every socket with 1001 (cut off after 2 s) before the HTTP drain. Upgraded sockets would otherwise hold server.close until its deadline. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] Kafka startup fetches KAFKA_TOPIC's metadata with auto-creation allowed, as Go's AllowAutoTopicCreation does. It fails when the topic is missing and the cluster does not create topics on first use. Readiness re-fetches the metadata. Consumers start a new group from the earliest offset and commit each record after its handler. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] The Express Compose API's S3_SECRET_KEY (and the gateway's ROOT_SECRET_KEY) is local-development-only-object-storage-secret (44 characters). The API runs the production image there, where *_SECRET_KEY needs 32+ characters. Express-only infra.compose patches change it; Django and Gin keep local-development-only-secret. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] doctor --architecture: routes on http-layer routers other than src/http/router.ts are mounted at the app root, so a path from the root is served as written. Before, a non-/api/v1 path was prefixed with /api/v1. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] feature-flags wires `const flags = lifecycle.register(createFlags(...)); void flags;` at the platform anchor. Like cache, modules receive the adapter from the composition root; ApiDependencies has no anchor to add it to. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [integrations] 2026-12-22 — [caps-integrations] Runtime harness: Express targets carry capabilities through the engine view's backend.server.requested, and capabilitiesOf resolves implications with dist/config/capabilities.js. Express program probes are written by stacks/express.mjs into praxisprobe/<name>.ts and run with node --import tsx/esm, like Gin's praxisprobe Go programs; generated projects get no praxis:probe script. In Compose mode, specs whose probes are only http/program/websocket run against published ports after an npm ci on the host. — branch feat/p2-caps-integrations — wave 3, branch `feat/p2-caps-integrations`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Express capability overlays live in the existing pro.capability.<id> folders (stack 'express'), not in new capability.<id> folders. A capability.<id> folder would take over Django and Gin, and the pro.capability.* names appear in their agent files and add. The generated TRANSITION rows give Express the same folder, and PENDING still blocks what is not done yet. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] 1.x manifest entries with no stack selector (the sentry, opentelemetry and compliance-audit env entries, the compliance and elk common overlays) are split into one entry per proStack. Django and Gin stay byte-identical and Express gets its own entries. The opentelemetry common overlay (ops/otel-collector.yml at the root, next to Compose) still applies to all three stacks. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] prometheus uses @prometheus-io/client 0.16.1, the maintained successor of prom-client, which is marked deprecated on npm. GET /metrics stays at the conventional path outside /api/v1, as on Gin and in the Kubernetes scrape config. It is documented in openapi.yaml, and the contract test exempts it from the /api/v1 prefix rule. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Metric counting and /metrics are wired by patching src/app.ts (find/replace on the health-router line), because the capability middleware slot runs after the health probes and the spec counts /api/v1/health/live. Sentry reporting is likewise patched in just before errorHandler. app.ts still has no anchors. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] OpenTelemetry starts in src/instrumentation.ts, loaded with node --import: in ESM, instrumentation has to patch before the app imports Express. It uses import-in-the-middle's in-thread hooks where Node supports them (24.11.1 and later; module.register() is deprecated on Node 26) and the loader thread otherwise. Without the hook Express is not instrumented, which I checked against a local OTLP receiver. It is a second composition-root entry that reads the same loadConfig. Without the preload the API logs a warning, except in production, where it refuses to start. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Stack descriptors gain capabilityFiles: files a capability adds outside the layer globs. The record lists them in their layer and in envAccess only when the capability is resolved (opentelemetry -> src/instrumentation.ts), so other Express records, AGENTS.md and the dependency-cruiser config are unchanged. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Production guards. sentry: refuses an http:// DSN, and the DSN is validated against @sentry/node's grammar, which refuses a public key with a dash; the SDK would otherwise disable itself silently. opentelemetry: requires OTEL_EXPORTER_OTLP_ENDPOINT and refuses OTEL_LOG_LEVEL DEBUG, VERBOSE or ALL; test/support/env.ts sets http://127.0.0.1:1 for tests. compliance-audit: AUDIT_RETENTION_DAYS of at least 90. prometheus and elk add no settings. The guards are patched in right after assertProductionSafe. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] compliance-audit on Express stores audit_events rows (a Prisma model and a migration with an UPDATE-refusing trigger; Prisma's drift check ignores the trigger) and also logs the shared audit line. The event is recorded on response finish via the middleware slot, so requests refused earlier by the rate limit or body limit are not audited. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Express's Logstash pipeline renames Filebeat's host object to beat_host before parsing the JSON line, because the API logs host as text. Express gets its own ops/elk, and the shared files apply only to Django and Gin, unchanged. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] Express program probes follow Gin's pattern: the harness writes praxisprobe/<name>.ts and runs it with the project's tsx. This replaces the npm run praxis:probe convention, which no generated project had. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] 2026-12-22 — [caps-observability] The sentry spec's DSN public key changed from praxis-runtime to praxisruntime, because the JS SDK rejects keys with a dash. Django and Gin pass with the new key. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] The audit trail is wired through a new optional `AppDependencies.audit` dependency, which `src/app.ts` runs right after `requestId` (patched in by the compliance-audit manifest). I did not add an early-middleware anchor to server.express, because that template is outside this slice's area. This runs it before the access log, rate limits, body limit and Idempotency-Key, the same place Gin runs it. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [observability] The Prometheus route template is recorded when Express sets `request.route` (a property setter on the request), so a route's error series carry the same full template as its successes, as Gin's `c.FullPath()` does. Unmatched requests are still labelled `unmatched` through the existing `routeTemplate()` fallback. — wave 3, branch `feat/p2-caps-observability`.
- 2026-12-22 — [ops] The generated TRANSITION row now also names `pro.capability.<id>` on Express for every capability that is not infrastructure-only. Deleting the PENDING line alone would have hit the resolver's 'no template, this is a bug' error. A PENDING entry still wins over the row, so the other pending capabilities are unaffected. Sibling slices will make the same edit, which may cause a small merge conflict. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] Express overlays live in the existing pro.capability folders, selected by stack 'express': `files/express` for root scope (ops/ sits beside docker-compose.yml, which is the workspace root in a full-stack project) and `files/express-backend` for backend scope. I did not create capability.<id> folders, because an own folder would take over on Django and Gin too. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] Compose patches for Express (nginx's TRUSTED_PROXIES and the k6 load-test service) went into infra.compose, because capability modules are composed before infra.compose writes docker-compose.yml. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] I kept the shared, stack-neutral image pins: nginx:1.30.3-alpine, prom/blackbox-exporter:v0.28.0 and grafana/k6:1.3.0 for the Express load-test service. All three tags exist on Docker Hub today. Newer ones exist (nginx 1.30.9, blackbox v0.30.0, k6 2.4.0), but bumping the shared patches would change Django and Gin output. That bump should be its own cross-stack change. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] With nginx selected, Express in production refuses to start without TRUSTED_PROXIES, because an untrusted proxy puts every client in one rate-limit bucket. Compose (uniquelocal) and Kubernetes (10.0.0.0/8) already set it. Render and Railway already prompt for it from .env.example. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] nginx on Express hides the API's security headers and sets its own with `always`, so each arrives once, nginx's own errors included. It keeps a caller's X-Request-ID or creates one, and passes it on. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] The builder now pre-ticks nginx for Express, because nginx is in RECOMMENDED_CAPABILITIES and is now available. I updated the builder snapshots and tests for this. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] For nginx, load-testing and synthetic-monitoring, the generated project's own tests are unit/contract tests of the config against the API's port, body limit and OpenAPI. The real-service tests are the harness Compose specs. I did not add conditional integration tests that would only skip in CI. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] I did not add PgBouncer or other Express-only infra for the six infrastructure capabilities. They stay language-neutral in infra.*, and Express passes their specs. The one Express-specific addition is the rate-limit note in k8s/README.md. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — [ops] I left EXPRESS_CAPABILITY_REASON unchanged, to keep merges with sibling slices simple. — wave 3, branch `feat/p2-caps-ops`.
- 2026-12-22 — Package budgets raised to 20,250,000 bytes unpacked and 1,400 files while the 1.x pro.* templates ship beside the 2.0 ones; packed size (13.45 MB) stays under 13.5 MB. Lower them when phase 3 retires the 1.x Django/Gin templates — wave 3 integration.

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
