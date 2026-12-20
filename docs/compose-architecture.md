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
| Package manager | Every Dockerfile installs and builds with the package manager in `praxis.config.json`. npm ships with Node, pnpm and Yarn come from Corepack, and Bun is installed from npm inside the image. Lockfiles and `pnpm-workspace.yaml` (pnpm's build-script approvals) are copied before install when present; `.npmrc` is not, so registry credentials stay out of image layers. |
| PostgreSQL | `postgres:16-alpine` with a `pg_isready` health check, a named volume and `DATABASE_URL=postgresql://app:app@postgres:5432/app`. |
| MongoDB | `mongo:7` started as a single-node replica set (Prisma needs one); the health check initiates it and reports healthy once it is primary. `DATABASE_URL=mongodb://mongo:27017/app?directConnection=true`. |
| Cache | Redis or Memcached with a health check and `CACHE_URL`. |
| Ordering | The backend depends on healthy database and cache services; the frontend depends on a healthy backend (`GET /health`). |
| Build context | Each build context gets its own `.dockerignore`, which keeps `node_modules`, build output and `.env` files out of images. |

The Compose file is for local development. Published ports bind to `127.0.0.1`; the database's host port is `${POSTGRES_PORT:-5432}` or `${MONGO_PORT:-27017}`, so a port already taken on the host can be moved from the shell or a root `.env` without editing the file, and the PostgreSQL user and password (`app`/`app`) are labelled in the file as local-development defaults to replace before any shared use.

## Praxis Pro topology

`pro.compose` starts from a Django or Go base. Capability overlays add only required services and commands: Redis before jobs, workers before scheduled/email work, and selected search/storage/telemetry services. Health-conditioned dependencies model readiness; `depends_on` alone is not treated as application readiness.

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
