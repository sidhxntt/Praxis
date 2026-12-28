# Docker Compose architecture

Docker Compose is the local production-shape topology. Every server backend (Express, Django, Gin) has it from one language-neutral template, `infra.compose`, composed after the stack and capability modules; it adds the frontend image in a full-stack project, and a frontend-only project receives its own Compose file when Docker is selected.

```mermaid
flowchart TD
    User[developer/operator] --> Compose
    Compose --> API
    Compose --> DB[(PostgreSQL or selected DB)]
    Compose --> Migrate[one-shot migrate]
    Compose --> Cache[(Redis when selected)]
    Compose --> Worker[worker when selected]
    Compose --> Scheduler[scheduler when selected]
    Compose --> Services[search/storage/telemetry when selected]
    Health[health conditions] --> API
    Health --> Worker
```

## One template, stack parameters

`infra.compose` has one `docker-compose.yml` (spec 7.4). What differs between the stacks is a row of the parameter table in [`cli/src/composer/infrastructure.ts`](../cli/src/composer/infrastructure.ts): the container port, the API's environment, how migrations run, the health check command, the build context, and the worker, scheduler and seed commands. The composer turns the row into `{{compose...}}` tokens, which the template and its capability patches use, so a new stack is a new row and a capability that starts a process reads the command from it (a stack without that parameter stops generation with a message naming it). Capabilities add services at `# @praxis:services`, variables at `# @praxis:api-environment` and dependencies at `# @praxis:api-dependencies`, the same patches on every stack. The Django and Gin rows reproduce their 1.x Compose files byte for byte.

## Express topology

For an Express backend, `docker-compose.yml` sits at the project root (also in a full-stack workspace): PostgreSQL, a one-shot `migrate` service built from the image's `migrate` target, and the API from the production image (`NODE_ENV=production`, so its guards apply), reading `.env` (`backend/.env` in a workspace) when it exists. The API waits for `migrate` to exit 0, which waits for a healthy PostgreSQL; the API's Compose health check runs the image's `healthcheck` command against `/api/v1/health/live`, so `docker compose up --build --wait` returns once it serves. Migrations never run when the API starts; apply new ones with `docker compose run --rm migrate`. The redis-cache capability adds Redis through the same `infra.compose` patches as Django and Gin. In a full-stack project `infra.compose` adds the frontend image and the `frontend` service on every server stack (spec 8.1; it waits for a healthy `api` and publishes `127.0.0.1:3000`), sets the API's `CORS_ORIGIN` to the Compose frontend and the frontend's dev server, and, for Next.js, `API_INTERNAL_URL: http://api:<port>` for server-side calls; `deployment.docker` adds the frontend image for a frontend-only project. The backend still performs readiness checks and graceful cleanup. The file has no `name:`, so the Compose project takes the folder's name and Express project names keep the npm rules.

| Piece | What is generated |
| --- | --- |
| Frontend image | `Dockerfile.frontend` for every framework. Next.js runs `next start` and copies `public/`; Vite, Vue and Astro serve `dist/` with nginx; Angular serves `dist/app/browser` with nginx. Static images ship an `nginx.conf` that falls back to `index.html` for client-side routes. |
| Backend image | `server.express`'s own `Dockerfile` (`backend/Dockerfile` in a workspace): a build stage, a `migrate` target with the Prisma CLI, and a distroless runtime with production dependencies only, a non-root numeric user and a `HEALTHCHECK`. |
| Frontend build args | The frontend's public variables (`NEXT_PUBLIC_*`, `VITE_*`, `PUBLIC_*` in its `.env.example`) are `ARG`s of `Dockerfile.frontend` and `args` of its Compose service, taken from the environment or a `.env` beside `docker-compose.yml`, because the bundle inlines them when it builds and the build context leaves every `.env` out. |
| Package manager | Every Dockerfile installs and builds with the package manager in `praxis.config.json`, at the release `package.json` pins in `packageManager`: npm and Bun are installed from npm at that release (`npm install --global npm@<release>` or `bun@<release>`), and Corepack runs pnpm and Yarn 1 at the release the field names. Installs are frozen (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`): the image reproduces the committed lockfile, and a build without one stops with a message that names the lockfile and the command that writes it. The download cache is a BuildKit cache mount, so it speeds up rebuilds and stays out of the image. `.npmrc` is never copied, so registry credentials stay out of image layers. |
| Full-stack images | Both services build from the repository root (`context: .`, `dockerfile: backend/Dockerfile` and `frontend/Dockerfile.frontend`), because the workspace's lockfile, root `package.json` and `pnpm-workspace.yaml` (workspace list, `allowBuilds`, overrides) live there. Each image copies those and every workspace's `package.json`, then installs only its own package: `npm ci --workspace backend`, `pnpm install --frozen-lockfile --filter ./backend`, `bun install --frozen-lockfile --filter ./backend`. Yarn 1 has no filtered install, but installs only the workspaces whose `package.json` is present, so a Yarn image copies only its own workspace's manifest and runs `yarn install --frozen-lockfile` with the full lockfile: the image holds that workspace's (and the root's) dependencies. Because Yarn 1's frozen install does not compare a workspace's `package.json` with `yarn.lock`, a Yarn image first checks that every dependency of its workspace has a `yarn.lock` entry and stops with a message naming the missing ones. For a Next.js + Express + PostgreSQL project the Yarn backend image went from 1.61 GB to 768 MB and the frontend image from 1.34 GB to 955 MB. No frontend image needs `backend/prisma`. Binaries such as `prisma` and `next` run from `PATH`, wherever the package manager linked them. A single-package project keeps its own folder as the context and installs at its root. |
| PostgreSQL | `postgres:17.12-alpine` with a `pg_isready` health check, a named volume and `DATABASE_URL=postgresql://app:app@postgres:5432/app`. MongoDB is no longer offered (F2). |
| Cache | Redis (`redis:8.8.6-alpine`, append-only, a named volume) with a health check and `REDIS_URL=redis://redis:6379/0`, with the redis-cache capability. |
| Ordering | The API depends on `migrate` finishing (which waits for a healthy PostgreSQL) and on a healthy Redis; the frontend depends on a healthy API (`/api/v1/health/live`). |
| Build context | The build context (the project root, also for a full-stack workspace) has a `.dockerignore` that keeps every `node_modules`, build output, `.env` file and `.npmrc` out of images. |
| Django and Gin beside a frontend | `docker-compose.yml` sits at the repository root; the API, `migrate`, worker, scheduler and seed services build from `./backend` (the stack's own Dockerfile and `.dockerignore`), the capabilities' `ops/` files are mounted from `./backend/ops`, and the root `.dockerignore` leaves `backend/` out of the frontend image's context. Gin's services read `backend/.env`. See [Full-stack architecture](fullstack-architecture.md). |

The Compose file is for local development. Published ports bind to `127.0.0.1`; the host ports are `${POSTGRES_PORT:-5432}`, `${REDIS_PORT:-6379}` and `${API_PORT:-4000}`, so a port already taken on the host can be moved from the shell or a root `.env` without editing the file, and the PostgreSQL user and password (`app`/`app`) are labelled in the file as local-development defaults to replace before any shared use.

## Django and Gin topology

The Django and Gin rows start from `postgres:17.12-alpine` and name the Compose project after the project. Capability overlays add only required services and commands: Redis before jobs, workers before scheduled/email work, and selected search/storage/telemetry services (object storage runs Versity Gateway on `localhost:7070`; Kafka gets its topic from `kafka-init` before the API starts). Health-conditioned dependencies model readiness; `depends_on` alone is not treated as application readiness. Django's and Go's API containers each wait for a one-shot `migrate` service (`manage.py migrate`, and the image's `/migrate` binary). The Go API's health check runs `/api healthcheck`, which follows the port in `PORT` (or its alias `HTTP_ADDRESS`). Every published port binds to `127.0.0.1`, and the fixed `app`/`app` credentials are labelled as local-development only.

## Ownership boundaries

- Compose owns containers, networks, volumes, environment injection, restart policy, and dependency conditions.
- Application processes own schema/migration semantics, request behavior, client lifecycle, and graceful shutdown.
- Kubernetes is a separate deployment model, not generated from Compose at runtime.
- Terraform provisions cloud foundations and managed services; it does not invoke Compose.

## Safe extension

Add a service only when a resolved selection requires it. Give stateful dependencies health checks and persistent volumes where appropriate. Use internal service names in container URLs and documented developer values in `.env.example`. Keep secrets external to committed Compose files.

## Authoritative sources and tests

- Standard: [`cli/templates/deployment.docker/`](../cli/templates/deployment.docker/)
- Server stacks: [`cli/templates/infra.compose/`](../cli/templates/infra.compose/) and the parameter table [`cli/src/composer/infrastructure.ts`](../cli/src/composer/infrastructure.ts)
- Tests: [`infraTemplates.test.ts`](../cli/tests/generator/infraTemplates.test.ts)
- Matrix: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts), [`deployment.test.ts`](../cli/tests/generator/deployment.test.ts), [`proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
