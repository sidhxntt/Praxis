# Docker Compose architecture

Docker Compose is the local production-shape topology. Standard projects receive it only when Docker is selected; Praxis Pro always includes `pro.compose` after stack/capability modules.

```mermaid
flowchart TD
    User[developer/operator] --> Compose
    Compose --> API
    Compose --> DB[(PostgreSQL or selected DB)]
    Compose --> Cache[(Redis/Memcached when selected)]
    Compose --> Worker[worker when selected]
    Compose --> Scheduler[scheduler when selected]
    Compose --> Services[search/storage/telemetry when selected]
    Health[health conditions] --> API
    Health --> Worker
```

## Standard topology

`deployment.docker` selects root/frontend/backend artifacts by project type and patches selected database/cache services and internal URLs. The backend still performs readiness checks and graceful cleanup.

| Piece | What is generated |
| --- | --- |
| Frontend image | `Dockerfile.frontend` for every framework. Next.js runs `next start` and copies `public/`; Vite, Vue and Astro serve `dist/` with nginx; Angular serves `dist/app/browser` with nginx. Static images ship an `nginx.conf` that falls back to `index.html` for client-side routes. |
| Backend image | `Dockerfile.backend`, only when the project has a backend. With PostgreSQL or MongoDB the image installs OpenSSL, runs `prisma generate` and keeps development dependencies so the Prisma CLI can apply the schema at start. Without a database it installs production dependencies only. |
| Package manager | Every Dockerfile installs and builds with the package manager in `praxis.config.json`, at the release `package.json` pins in `packageManager`: npm and Bun are installed from npm at that release (`npm install --global npm@<release>` or `bun@<release>`), and Corepack runs pnpm and Yarn 1 at the release the field names. Installs are frozen (`npm ci`, `pnpm install --frozen-lockfile`, `yarn install --frozen-lockfile`, `bun install --frozen-lockfile`): the image reproduces the committed lockfile, and a build without one stops with a message that names the lockfile and the command that writes it. The download cache is a BuildKit cache mount, so it speeds up rebuilds and stays out of the image. `.npmrc` is never copied, so registry credentials stay out of image layers. |
| Full-stack images | Both services build from the repository root (`context: .`, `dockerfile: backend/Dockerfile.backend` and `frontend/Dockerfile.frontend`), because the workspace's lockfile, root `package.json` and `pnpm-workspace.yaml` (workspace list, `allowBuilds`, overrides) live there. Each image copies those and every workspace's `package.json`, then installs only its own package: `npm ci --workspace backend`, `pnpm install --frozen-lockfile --filter ./backend`, `bun install --frozen-lockfile --filter ./backend`. Yarn 1 has no filtered install, but installs only the workspaces whose `package.json` is present, so a Yarn image copies only its own workspace's manifest and runs `yarn install --frozen-lockfile` with the full lockfile: the image holds that workspace's (and the root's) dependencies. Because Yarn 1's frozen install does not compare a workspace's `package.json` with `yarn.lock`, a Yarn image first checks that every dependency of its workspace has a `yarn.lock` entry and stops with a message naming the missing ones. For a Next.js + Express + PostgreSQL project the Yarn backend image went from 1.61 GB to 768 MB and the frontend image from 1.34 GB to 955 MB. No frontend image needs `backend/prisma`. Binaries such as `prisma` and `next` run from `PATH`, wherever the package manager linked them. A single-package project keeps its own folder as the context and installs at its root. |
| PostgreSQL | `postgres:16-alpine` with a `pg_isready` health check, a named volume and `DATABASE_URL=postgresql://app:app@postgres:5432/app`. |
| MongoDB | `mongo:7` started as a single-node replica set (Prisma needs one); the health check initiates it and reports healthy once it is primary. `DATABASE_URL=mongodb://mongo:27017/app?directConnection=true`. |
| Cache | Redis or Memcached with a health check and `CACHE_URL`. |
| Ordering | The backend depends on healthy database and cache services; the frontend depends on a healthy backend (`GET /health`). |
| Build context | The build context (the project root, also for a full-stack workspace) has a `.dockerignore` that keeps every `node_modules`, build output, `.env` file and `.npmrc` out of images. |

The Compose file is for local development. Published ports bind to `127.0.0.1`; the database's host port is `${POSTGRES_PORT:-5432}` or `${MONGO_PORT:-27017}`, so a port already taken on the host can be moved from the shell or a root `.env` without editing the file, and the PostgreSQL user and password (`app`/`app`) are labelled in the file as local-development defaults to replace before any shared use.

## Praxis Pro topology

`pro.compose` starts from a Django or Go base with `postgres:17-alpine`. Capability overlays add only required services and commands: Redis before jobs, workers before scheduled/email work, and selected search/storage/telemetry services (object storage runs Versity Gateway on `localhost:7070`; Kafka gets its topic from `kafka-init` before the API starts). Health-conditioned dependencies model readiness; `depends_on` alone is not treated as application readiness. Django's API container runs `migrate` before Gunicorn; Go's waits for a one-shot golang-migrate `migrate` service. The Go API's health check runs `/api healthcheck`, which follows the port in `HTTP_ADDRESS`. Every published port binds to `127.0.0.1`, and the fixed `app`/`app` credentials are labelled as local-development only.

## Ownership boundaries

- Compose owns containers, networks, volumes, environment injection, restart policy, and dependency conditions.
- Application processes own schema/migration semantics, request behavior, client lifecycle, and graceful shutdown.
- Kubernetes is a separate deployment model, not generated from Compose at runtime.
- Terraform provisions cloud foundations and managed services; it does not invoke Compose.

## Safe extension

Add a service only when a resolved selection requires it. Give stateful dependencies health checks and persistent volumes where appropriate. Use internal service names in container URLs and documented developer values in `.env.example`. Keep secrets external to committed Compose files.

## Authoritative sources and tests

- Standard: [`cli/templates/deployment.docker/`](../cli/templates/deployment.docker/)
- Pro: [`cli/templates/pro.compose/`](../cli/templates/pro.compose/)
- Matrix: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts), [`deployment.test.ts`](../cli/tests/generator/deployment.test.ts), [`proMatrix.test.ts`](../cli/tests/generator/proMatrix.test.ts)
