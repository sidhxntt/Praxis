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
server.express
[auth.self-hosted | auth.clerk | auth.supabase]
[cache.redis]
foundation.core
deployment.<target>...
```

These are the template folders composed today; `praxis.config.json` records the 2.0 module IDs (`server.express`, `database.postgres`, `auth.jwt`, `capability.redis-cache`, `infra.compose`, `foundation.core`, ...). The backend is written at the project root. Vercel and Netlify host frontends, so the compatibility rules reject them for backend-only projects.

### Fullstack

Selected modules:

```text
base.workspace
frontend.<framework>
styling.tailwind-shadcn
[ui.<style>]
server.express
[auth.self-hosted | auth.clerk | auth.supabase]
[cache.redis]
foundation.core
deployment.<target>...
```

`base.workspace` establishes `frontend/` and `backend/` package boundaries and root scripts. Scope mapping sends frontend/backend contributions to the corresponding directory.

## Standard backend composition

`server.express` supplies the 2.0 layout and its production baseline: the composition root, typed config, platform adapters (PostgreSQL through Prisma among them), the HTTP layer with health probes under `/api/v1`, the OpenAPI contract, the image, Compose and CI. Optional modules layer on behavior, and `foundation.core` writes the architecture record and the agent files last:

```mermaid
flowchart TD
    Express[server.express, PostgreSQL included] --> Auth{auth}
    Auth -->|jwt| Self[auth.self-hosted]
    Auth -->|clerk| Clerk[auth.clerk]
    Auth -->|supabase| Supabase[auth.supabase]
    Auth -->|none| None[No auth module]
    Self --> Cache{redis-cache}
    Clerk --> Cache
    Supabase --> Cache
    None --> Cache
    Cache --> Redis[cache.redis]
    Cache --> NoCache[No cache module]
    Redis --> Foundation[foundation.core]
    NoCache --> Foundation
```

Every Express backend has PostgreSQL (F2): a 1.x MongoDB or `none` reads as PostgreSQL, and Memcached as the redis-cache capability (F3). See [Express backend architecture](express-architecture.md).

## Deployment modules

Deployment targets are independent modules and may be combined when compatible:

- `deployment.vercel` contributes frontend deployment configuration.
- `deployment.netlify` writes `netlify.toml` at the repository root for every frontend framework; like Vercel it requires a frontend. The publish directory is the framework's build output: `.next` for Next.js, which Netlify serves through its OpenNext adapter, declared as `[[plugins]] package = "@netlify/plugin-nextjs"` without a version (Netlify installs it from its plugin directory, so `package.json` does not list it); `dist` for Vite, Vue and Astro (static output); and `dist/app/browser` for Angular (the `app` project in `angular.json`, which sets no `outputPath`). Netlify adds the Next.js adapter by itself only to sites created in its UI: a site created through its API, with no plugin, uploaded `.next/` as static files and answered 404 with no functions, so the file declares it for every Next.js project, frontend-only and full-stack. Vite, Vue and Angular get a single-page fallback (`/*` to `/index.html`, status 200, not forced, so existing files win); Next.js and Astro need none. `NODE_VERSION` is `24`, the Node.js major of the generated CI. In a full-stack workspace `base = "frontend"`: Netlify installs and builds in `frontend/`, and every package manager installs the whole workspace from the root lockfile from there. Netlify's package directory can be set only in its UI (the `netlify.toml` schema has no such key), so the file uses the base directory alone, which a root `netlify.toml` sets without any UI step.
- Netlify runs its own dependency install before the build command and has no setting to skip it, so `netlify.toml` steers that install with Netlify's variables. pnpm and Bun: `PNPM_FLAGS` and `BUN_FLAGS` are `--frozen-lockfile`, so Netlify's install is the frozen one. npm has no frozen `install`: `NPM_FLAGS = "--dry-run"` makes Netlify's `npm install` write nothing, and the build command starts with `npm ci`. Yarn: `YARN_FLAGS = "--frozen-lockfile --no-ignore-optional"`. Netlify documents `--ignore-optional` among its default Yarn flags, which drops the native binaries the build tools load, and Yarn 1.22 does not let a later `--no-ignore-optional` undo it, so the build command starts with `yarn install --frozen-lockfile --check-files`, which restores any file `yarn.lock` pins that is missing. The pin: `NPM_VERSION` and `BUN_VERSION` are the pinned releases, which Netlify installs; for pnpm and Yarn, Netlify enables Corepack (Node.js 24 ships it) and Corepack runs the release `packageManager` names; `engines` and npm's `engine-strict` refuse another major, as everywhere else.
- `deployment.railway` and `deployment.render` require a backend. In a fullstack workspace both build from the repository root, where the lockfile and install policy live, and filter their build, start and pre-deploy commands to the backend workspace; they redeploy only when `backend/` or a root install file changes (see [Full-stack architecture](fullstack-architecture.md#deployment-from-the-workspace-root)).
- `deployment.railway` writes Railway Infrastructure as Code, `.railway/railway.ts` (`railway config plan` / `railway config apply`), because Railway no longer accepts `railway.json` for new services. With PostgreSQL it declares a managed `postgres` database, wires `DATABASE_URL` to it and runs `db:deploy` (`prisma migrate deploy`) as the pre-deploy command. Every other backend variable is listed with `preserve()`, so Railway keeps the value set in its dashboard.
- `deployment.render` writes a `render.yaml` Blueprint. With PostgreSQL it adds a managed database (private network only), `DATABASE_URL` from its connection string and `db:deploy` as `preDeployCommand`; the other backend variables are `sync: false`, so Render asks for them when the Blueprint is created. Render runs `preDeployCommand` only on paid instance types, and the Blueprint sets no `plan`, so Render proposes paid ones; with `plan: free` its validator rejects `preDeployCommand`. For the free type, add `plan: free`, remove `preDeployCommand` and run the command the comment names from a shell after each schema change.
- Neither platform provides a MongoDB that Prisma can use (Prisma needs a replica set), so with MongoDB both ask for `DATABASE_URL` and run `db:push` before each deploy.
- `vercel.json`, `netlify.toml`, `.railway/railway.ts`, `render.yaml` and the Dockerfiles run the package manager chosen for the project, not a hard-coded `npm`, and install from the lockfile: `vercel.json`'s `installCommand` and `render.yaml`'s `buildCommand` use the same frozen install as CI and Docker, Railpack installs pnpm, Yarn and Bun with a frozen lockfile and is told to use `npm ci` for npm (`RAILPACK_NODE_NPM_INSTALL`). Railpack and Vercel read `packageManager`: a full-stack pnpm project deployed to Vercel and Railway on 21 December 2026 installed with the pinned pnpm 12.29.0 on both, with no extra setting, and on Render the same kind of project built from the repository root with `pnpm install --frozen-lockfile --filter ./backend` on pnpm 12.29.0 and answered `/health`. Yarn was not deployed to Vercel; if a Vercel build does not use the pinned Yarn release, set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project's environment variables (without Corepack, Vercel picks npm by Node.js version). On Render, npm is the one bundled with the service's Node.js version, pnpm 10 and later switch themselves to the pinned release, Yarn is Render's preinstalled 1.x, and `BUN_VERSION` pins Bun. With npm's `engine-strict`, an npm of another major on a platform stops the install with a message naming the required major. A Bun project's root `preinstall` script does the same for a Bun of another major than `engines.bun` (Bun itself ignores `packageManager` and `engines`); `render.yaml`'s `BUN_VERSION` installs the pinned release, and a filtered `bun install --filter`, as a full-stack `render.yaml` runs, skips the root script.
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
- Standard manifests: [`cli/templates/server.express/`](../cli/templates/server.express/), [`cli/templates/foundation.core/`](../cli/templates/foundation.core/), [`cli/templates/deployment.docker/`](../cli/templates/deployment.docker/), [`cli/templates/deployment.netlify/`](../cli/templates/deployment.netlify/)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts); Netlify: [`cli/tests/generator/netlify.test.ts`](../cli/tests/generator/netlify.test.ts)
