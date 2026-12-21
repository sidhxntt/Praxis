# Standard Praxis projects

Standard projects (`schemaVersion` 3 today; version 1 files are still read) compose frontend, Express backend, and deployment modules according to `projectType`.

Detailed runtime guides: [frontend](standard-frontend-architecture.md), [Express backend](express-architecture.md), [fullstack workspace](fullstack-architecture.md), and [Docker Compose](compose-architecture.md).

## Project families

### Frontend

Selected modules:

```text
frontend.<framework>
styling.tailwind-shadcn
[ui.<style>]
deployment.<target>...
```

The files are written at the project root. No backend, database, auth, or cache module is selected.

### Backend

Selected modules:

```text
backend.express
[database.<provider>]
[auth.<provider>]
[cache.<provider>]
deployment.<target>...
```

The backend is written at the project root. Vercel is rejected for backend-only projects by the current compatibility rules.

### Fullstack

Selected modules:

```text
base.workspace
frontend.<framework>
styling.tailwind-shadcn
[ui.<style>]
backend.express
[database.<provider>]
[auth.<provider>]
[cache.<provider>]
deployment.<target>...
```

`base.workspace` establishes `frontend/` and `backend/` package boundaries and root scripts. Scope mapping sends frontend/backend contributions to the corresponding directory.

## Standard backend composition

`backend.express` supplies the server lifecycle, health endpoint, package scripts, and environment baseline. Optional modules layer on behavior:

```mermaid
flowchart TD
    Express[backend.express] --> DB{database}
    DB -->|postgres| Postgres[database.postgres]
    DB -->|mongo| Mongo[database.mongo]
    DB -->|none| NoDB[No database module]
    Postgres --> Auth{auth}
    Mongo --> Auth
    NoDB --> Auth
    Auth --> Self[auth.self-hosted]
    Auth --> Clerk[auth.clerk]
    Auth --> Supabase[auth.supabase]
    Auth --> None[No auth module]
    Self --> Cache{cache}
    Clerk --> Cache
    Supabase --> Cache
    None --> Cache
    Cache --> Redis[cache.redis]
    Cache --> Memcached[cache.memcached]
    Cache --> NoCache[No cache module]
```

Self-hosted authentication requires a database. External auth providers can be selected without a local database because identity storage is external.

## Deployment modules

Deployment targets are independent modules and may be combined when compatible:

- `deployment.vercel` contributes frontend deployment configuration.
- `deployment.railway` and `deployment.render` require a backend. In a fullstack workspace both build from the repository root, where the lockfile and install policy live, and filter their build, start and pre-deploy commands to the backend workspace; they redeploy only when `backend/` or a root install file changes (see [Full-stack architecture](fullstack-architecture.md#deployment-from-the-workspace-root)).
- `deployment.railway` writes Railway Infrastructure as Code, `.railway/railway.ts` (`railway config plan` / `railway config apply`), because Railway no longer accepts `railway.json` for new services. With PostgreSQL it declares a managed `postgres` database, wires `DATABASE_URL` to it and runs `db:deploy` (`prisma migrate deploy`) as the pre-deploy command. Every other backend variable is listed with `preserve()`, so Railway keeps the value set in its dashboard.
- `deployment.render` writes a `render.yaml` Blueprint. With PostgreSQL it adds a managed database (private network only), `DATABASE_URL` from its connection string and `db:deploy` as `preDeployCommand`; the other backend variables are `sync: false`, so Render asks for them when the Blueprint is created.
- Neither platform provides a MongoDB that Prisma can use (Prisma needs a replica set), so with MongoDB both ask for `DATABASE_URL` and run `db:push` before each deploy.
- `vercel.json`, `.railway/railway.ts`, `render.yaml` and the Dockerfiles run the package manager chosen for the project, not a hard-coded `npm`, and install from the lockfile: `vercel.json`'s `installCommand` and `render.yaml`'s `buildCommand` use the same frozen install as CI and Docker, Railpack installs pnpm, Yarn and Bun with a frozen lockfile and is told to use `npm ci` for npm (`RAILPACK_NODE_NPM_INSTALL`). Railpack and Vercel read `packageManager`; on Vercel, set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project's environment variables so the build uses the pinned pnpm or Yarn release (otherwise Vercel picks pnpm by lockfile version and npm by Node.js version). On Render, npm is the one bundled with the service's Node.js version, pnpm 10 and later switch themselves to the pinned release, Yarn is Render's preinstalled 1.x, and `BUN_VERSION` pins Bun. With npm's `engine-strict`, an npm of another major on a platform stops the install with a message naming the required major. A Bun project's root `preinstall` script does the same for a Bun of another major than `engines.bun` (Bun itself ignores `packageManager` and `engines`); `render.yaml`'s `BUN_VERSION` installs the pinned release, and a filtered `bun install --filter`, as a full-stack `render.yaml` runs, skips the root script.
- `deployment.docker` patches the generated topology according to project type, database, and cache.

Deployment modules consume the same configuration selectors as application modules; they do not rediscover the project by scanning files.

## Example: fullstack Next + Express + PostgreSQL + Redis

```mermaid
flowchart LR
    Browser --> Next[Next.js frontend]
    Next --> API[Express API]
    API --> PG[(PostgreSQL)]
    API --> R[(Redis)]
    Docker[Docker Compose] --> Next
    Docker --> API
    Docker --> PG
    Docker --> R
```

The frontend and backend remain separate packages. Database and cache clients are backend-scoped. Docker patches internal service URLs into the backend environment while `.env.example` documents developer-facing values.

## Authoritative sources

- Selection rules: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Configuration compatibility: [`cli/src/config/schema.ts`](../cli/src/config/schema.ts)
- Standard manifests: [`cli/templates/backend.express/`](../cli/templates/backend.express/), [`cli/templates/database.postgres/`](../cli/templates/database.postgres/), [`cli/templates/deployment.docker/`](../cli/templates/deployment.docker/)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
