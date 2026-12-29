# Full-stack architecture

A full-stack project pairs any of the five frontends (Next.js, Vite React, Vue, Astro, Angular) with any backend: a server stack (Express, Django or Gin) in `backend/`, or a serverless platform (Convex, Supabase) whose folder sits at the root.

```text
my-app/
├── frontend/                   any of the five frameworks (Node, a package-manager workspace)
├── backend/                    express | django | gin   — or —   convex/ | supabase/ at the root
├── e2e/api.e2e.mts             server stacks: calls the running stack through the typed client
├── scripts/backend.mjs         Django and Gin: runs a backend command with backend/.env loaded
├── docker-compose.yml          server stacks: frontend + API + PostgreSQL + the capabilities' services
├── .github/workflows/ci.yml    the frontend, the typed-client check and the end-to-end job
├── .github/workflows/backend.yml   server stacks: the backend's own checks, when backend/ changes
├── package.json                root scripts (Node is always present in a full-stack project)
├── AGENTS.md  ARCHITECTURE.md  CLAUDE.md
└── praxis.config.json  praxis.architecture.json  praxis.fingerprints.json
```

`workspace.fullstack` is served by `base.workspace` on Express, Django and Gin; on Convex and Supabase the platform module writes the root itself. Manifest scope mapping sends frontend contributions to `frontend/`, backend contributions to `backend/`, and Compose, CI and deploy files to the root. The architecture record (`praxis.architecture.json`) has `root: "backend"` and `frontend: "frontend"` on the server stacks, `root: ""` on the platforms.

```mermaid
flowchart LR
    Browser --> Frontend
    Frontend -->|typed client, /api/v1| API[Express, Django or Gin API]
    API --> DB[(PostgreSQL)]
    API --> Services[(capability services)]
    Compose[Docker Compose] --> Frontend
    Compose --> API
    Compose --> DB
    Compose --> Services
```

The two sides never import each other's source. The HTTP contract (`backend/openapi/openapi.yaml`) and environment configuration are the boundary.

You need Node.js 24 for every full-stack project, plus PDM and Python for Django, Go for Gin, and Docker for the server stacks and Supabase. Praxis writes the two sides and the link between them, not your screens or business logic.

## Root commands

The root `package.json` defines the same commands for every backend language. Express keeps its npm workspace (`workspaces: ["frontend", "backend"]`); Django and Gin are not npm workspaces (`workspaces: ["frontend"]`), so their scripts call `pdm` or `go` in `backend/`. The package-manager question applies to the Node parts only.

| Script | Express | Django | Gin |
| --- | --- | --- | --- |
| `dev` | `dev:backend` and `dev:frontend` with `concurrently` | same | same |
| `dev:backend` | `cd backend && <pm> run dev` | `node scripts/backend.mjs pdm run dev` | `node scripts/backend.mjs go run ./cmd/api` |
| `lint`, `test` | the frontend's, then the backend's | `lint:frontend`/`test:frontend`, then `pdm run format-check, lint, typecheck, architecture` / `pdm run test` | then `go vet` and golangci-lint / `go test ./...` |
| `build` | both workspaces | the frontend (the API is an image) | the frontend, then `go build ./...` |
| `verify` | `npx praxiflow@<version> verify` | same | same |
| `api:client` | `praxiflow client backend/openapi/openapi.yaml --out frontend/<dir>` | same (`api:schema` first rewrites the contract: `pdm run schema`) | same |
| `e2e` | `node e2e/api.e2e.mts` against the running stack | same | same |

`scripts/backend.mjs` exists because Django and Gin read only their process environment and load no `.env` file by themselves: it loads `backend/.env` the way Compose and the deploy targets give the API its settings, with shell variables winning.

## The API link

| Piece | Where | Default |
| --- | --- | --- |
| API port | `backend/.env.example` `PORT` | Express 4000, Django 8000, Gin 8080 |
| Frontend port | framework default | Next.js 3000, Vite and Vue 5173, Astro 4321, Angular 4200 |
| API address | `frontend/.env.example`: `NEXT_PUBLIC_API_URL`, `VITE_API_URL` (Vite, Vue) or `PUBLIC_API_URL` (Astro); Angular keeps `API_URL` in `src/app/api.ts` | `http://localhost:<API port>` |
| Server-side address (Next.js) | `API_INTERNAL_URL`, set by `docker-compose.yml` | `http://api:<API port>` inside Compose |
| CORS | `backend/.env.example` `CORS_ORIGIN` (the dev server); `docker-compose.yml` sets it to the Compose frontend and the dev server | `http://localhost:3000` plus the dev origin |
| Example call | `lib/api.*` (Next.js), `src/lib/api.*` (Vite, Vue, Astro), `src/app/api.ts` (Angular): `apiFetch` and `getHealth()` | Next.js also gets an `/status` page that renders the backend health |
| Typed client | `frontend/lib/api-client/index.ts` (Next.js) or `frontend/src/api/index.ts` | written from the contract at generation |

The helpers are the same on every server stack, because the health paths and the error envelope are; only the stack name and port differ. A backend-only project gets an empty `CORS_ORIGIN`.

## The typed client and its staleness check

Generation writes the frontend's typed client with `praxiflow client backend/openapi/openapi.yaml --out frontend/<dir>`, exactly as the root `api:client` script does, and the project commits it. The frontend's ESLint configuration ignores the folder (the client carries its own `eslint-disable`). `praxiflow add resource|endpoint` rewrites it whenever it changes the contract. On Django the contract is drf-spectacular's schema, committed as `openapi/openapi.yaml`: `backend.yml` fails when it no longer matches the views (`pdm run schema-check`), and `ci.yml`'s `api-client` job fails when the client no longer matches the contract, so the chain views → contract → client is checked end to end.

## CI

One workflow, `ci.yml`, runs on every pull request and every push to `main`:

- `check` (Express) or `frontend` (Django, Gin): the frozen install, lint, test and build, with the public settings from `.env.example`, then `praxiflow doctor`;
- `api-client`: regenerates the client and fails when `git status` shows a difference;
- `e2e`: writes throwaway values for the secrets `backend/.env.example` leaves blank, starts the stack with `docker compose up --build --wait`, runs `e2e/api.e2e.mts`, prints the service logs on failure and takes the stack down.

`backend.yml` runs the stack's own checks (format, lint, types, architecture, tests against PostgreSQL, the migration and schema checks, the audit, Trivy, Checkov and the SBOM) with `working-directory: backend`, and only when `backend/` or the workflow changes. Its last check, `praxiflow verify --fast`, covers both sides, so on Django and Gin the job also sets up Node.js and installs the workspace's packages from the root lockfile. On Convex and Supabase, `ci.yml` builds the frontend and `convex.yml` or `supabase.yml` runs the platform's checks.

## End-to-end check

`e2e/api.e2e.mts` (Node 24 runs it as TypeScript) imports the frontend's typed client and checks, against the Compose stack: liveness and readiness through the client, the CORS preflight from the frontend's origin, that an unlisted origin is refused, the error envelope with its request ID, that the frontend serves HTML, and on Next.js that `/status` shows the API as `ok` (a server-side call through `API_INTERNAL_URL`). `E2E_API_URL`, `E2E_FRONTEND_URL` and `E2E_ORIGIN` point it at another stack.

## Docker Compose

A full-stack server project's `docker-compose.yml` always runs the frontend beside the API (`infra.compose`): the frontend image builds from the repository root (`context: .`, `dockerfile: frontend/Dockerfile.frontend`) with its public settings as build arguments, publishes `127.0.0.1:3000`, and waits for the API's health check. Express's API builds from the root too (`dockerfile: backend/Dockerfile`), because the workspace's lockfile and install policy live there. Django's and Gin's build from `./backend` alone; the root `.dockerignore` leaves `backend/` out of the frontend image's context, and the capabilities' `ops/` files (Prometheus, nginx, collectors, load tests) are mounted from `./backend/ops`.

Each Dockerfile copies the root manifest, the lockfile and the workspace members' `package.json` (beside Django or Gin, the frontend's only), stops with a clear message when the lockfile was never committed, and installs with a frozen lockfile: `npm ci --workspace <package>`, `pnpm install --frozen-lockfile --filter ./<package>`, `bun install --frozen-lockfile --filter ./<package>`, or, for Yarn 1, which has no filtered install, `yarn install --frozen-lockfile` with only the target workspace's `package.json` copied. Yarn 1's frozen install checks only the root `package.json` against `yarn.lock`, so a Yarn image checks that `yarn.lock` has an entry for every dependency of its workspace, and CI runs `yarn check --integrity`.

## Deployment

Vercel and Netlify host the frontend; Docker, Railway and Render host the backend. Both platforms run Python and Go services, so the backend targets apply to every server stack:

| Target | Express | Django | Gin |
| --- | --- | --- | --- |
| Docker | the API and frontend images, Compose | same | same |
| Render (`render.yaml`) | Node runtime, from the repository root with the workspace filter | Docker runtime with the production image, `rootDir: backend`, `preDeployCommand: python manage.py migrate --noinput`, `DJANGO_SECRET_KEY` generated by Render | native Go runtime, `rootDir: backend`, `go build -o bin/ ./cmd/...`, `startCommand: ./bin/api`, `preDeployCommand: ./bin/migrate` |
| Railway (`.railway/railway.ts`) | Railpack from the root, watch patterns on `backend/**` and the install files | Dockerfile builder, `rootDirectory: "backend"`, `preDeploy: ["python", "manage.py", "migrate", "--noinput"]` | Railpack Go with a build command, `start: "./bin/api"`, `preDeploy: "./bin/migrate"` |

Gin uses native Go builds on Render and Railway because its image's `ENTRYPOINT` is `/api`: a start or pre-deploy command the platform appends would be read as an argument. Workers and schedulers (background-jobs, scheduled-jobs) get their own services with the stack's commands (Celery worker and beat, `./bin/worker`, `./bin/scheduler`), with managed Redis where the capabilities need it; Kafka, Elasticsearch, S3 and SMTP are left to a managed service, with a note. Every `.env.example` key becomes a `preserve()` variable on Railway and a `sync: false` prompt on Render.

Refused, with the reason and what to choose:

- Railway for a Django or Gin backend on its own: `.railway/railway.ts` is run by the `railway` npm package, and such a project has no `package.json`; choose Render or Docker, or a full-stack project.
- Railway and Render beside Convex or Supabase: the platform hosts the backend.
- A Docker image of the frontend beside Convex or Supabase: the frontend imports the platform's generated code from the repository root, outside the frontend image.

The Express workspace's deploy files install from the root lockfile: `frontend/vercel.json` sets `installCommand` to the frozen install; the root `netlify.toml` sets `base = "frontend"`; Railway and Render build from the root and select the backend workspace (`npm run --workspace backend`, `pnpm --filter ./backend run`, `yarn workspace <name>-backend run`, `bun run --cwd backend`). A Bun project's `render.yaml` sets `BUN_VERSION`. None of these files was deployed to Vercel, Netlify, Railway or Render from this repository; they are checked by the generator tests.

## Serverless full-stack

Beside Convex or Supabase the frontend gets the platform's client and its env wiring (the Convex provider or client, the Supabase browser client with its publishable-key validator); there is no backend Compose. The root scripts run both sides (`dev`, `lint`, `test`, `verify`), `build` builds the frontend.

## Runtime harness

`cli/scripts/runtime/fullstack.mjs` runs the pairs: generate and install with the built CLI, build, `praxiflow verify` (full), then an end-to-end call through the frontend's client (Compose and `e2e/api.e2e.mts` on the server stacks; the Convex client against an anonymous local backend; the Supabase client against a local stack). `--tier core` is the representative set a pull request runs, each frontend once and each backend once (Next.js + Django, Vite + Gin, Vue + Express, Astro + Supabase, Angular + Convex); `--tier nightly` is all 25 pairs.

## Extension rules

- Put browser code and public environment variables under `frontend/`.
- Put secrets, persistence, auth middleware, and cache clients under `backend/`.
- Keep cross-boundary contracts explicit through the OpenAPI contract and the typed client rather than shared runtime imports; after changing a route, run `api:client` (Django: `api:schema` first) and commit both.
- Keep `CORS_ORIGIN` in `backend/.env` and in `docker-compose.yml` in step with where the frontend runs.

## Authoritative sources and tests

- Workspace module: [`cli/templates/base.workspace/`](../cli/templates/base.workspace/) (`files/common` and `files/ci` for Express; `files/polyglot`, `files/django`, `files/gin` for Django and Gin; `files/e2e` for every server stack)
- API link: [`cli/templates/server.express/files/frontend/`](../cli/templates/server.express/files/frontend/), used by every server stack
- Compose frontend service: [`cli/templates/infra.compose/`](../cli/templates/infra.compose/)
- Typed client at generation: [`cli/src/generator/apiClient.ts`](../cli/src/generator/apiClient.ts)
- Tests: [`cli/tests/generator/fullstackLanguages.test.ts`](../cli/tests/generator/fullstackLanguages.test.ts), [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
- Runtime pairs: [`cli/scripts/runtime/fullstack.mjs`](../cli/scripts/runtime/fullstack.mjs)
