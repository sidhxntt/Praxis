# Project shapes and deploy targets

A Praxis project has one of three shapes (`--type`, `shape` in `praxis.config.json`). The backend, when there is one, is a server stack or a serverless platform; the frontend, when there is one, is one of five frameworks. This page shows which modules each shape composes and how the deploy targets attach.

Detailed runtime guides: [frontend](standard-frontend-architecture.md), [Express backend](express-architecture.md), [Django/DRF](django-architecture.md), [Go/Gin](gin-architecture.md), [serverless](serverless-architecture.md), [full-stack workspace](fullstack-architecture.md), and [Docker Compose](compose-architecture.md).

## Shapes

### Frontend

```text
frontend.<framework>
styling.tailwind-shadcn
[ui.<style>]
foundation.design
deployment.<target>...
```

The files are written at the project root. No backend, database, auth or capability module is selected. Vercel, Netlify and Docker can host it. Every frontend, in every shape, also ships the [SEO and AI-search basics](standard-frontend-architecture.md#seo-and-ai-search). `foundation.design` comes with every frontend, in every shape: skills in `.claude/skills/`, agent guides in `docs/agents/` and a design decisions section in `DESIGN.md` ([Design and agent kit](design-kit.md)).

`[ui.<style>]` is an optional landing-page template. Every one ships for every frontend (Next.js, Vite, Vue and Astro in TypeScript or JavaScript, Angular in TypeScript), in every shape that has a frontend: frontend-only at the root, and full-stack in `frontend/` beside a server backend or a Convex or Supabase platform folder. The template's page replaces the starter's, and its core and wrapper land in the framework's components folder ([where each file lands](standard-frontend-architecture.md#landing-page-templates)). Without one the frontend gets the plain starter page.

### Backend

Server (Express, Django or Gin):

```text
server.<stack>
database.postgres
[auth.jwt | auth.clerk | auth.supabase] [auth.social] [auth.fine-grained]
[capability.<id>...]
infra.compose  [infra.kubernetes]  [infra.terraform.shared + infra.terraform.<cloud>]
foundation.core
[deployment.docker | deployment.railway | deployment.render]
```

Serverless (Convex or Supabase):

```text
serverless.<platform>
[auth.clerk] [auth.social] [auth.fine-grained]
[capability.<id>...]      (only those that apply to the platform)
foundation.core
```

The backend is written at the project root. Vercel and Netlify host frontends, so the compatibility rules refuse them for backend-only projects. Among the server stacks, Clerk and Supabase Auth are Express-only in this build (not available yet on Django and Gin). Docker and Render host every server stack; Railway hosts Express, and Django or Gin only beside a frontend, because Praxis writes the Railway project as code that the `railway` npm package runs.

### Full-stack

Server (Express, Django or Gin):

```text
workspace.fullstack
frontend.<framework>  styling.tailwind-shadcn  [ui.<style>]
server.<stack>  database.postgres  [auth.*]  [capability.<id>...]
infra.compose  [infra.kubernetes]  [infra.terraform.*]
foundation.core
foundation.design
deployment.<target>...
```

`workspace.fullstack` establishes the `frontend/` and `backend/` package boundaries and the root scripts (`dev`, `test`, `lint`, `verify`, `api:client`); scope mapping sends frontend and backend contributions to the matching folder. The frontend modules compose right after the workspace, because the stack patches files the frontend writes.

Serverless (Convex or Supabase): the platform folder (`convex/` or `supabase/`) sits at the repository root beside `frontend/`; there is no `backend/` folder and no Compose file. The frontend gets the platform's client, provider and environment wiring, and Vercel or Netlify deploy it while the platform deploys the backend.

Django and Gin pair with every frontend the same way as Express: `workspace.fullstack` writes the root, `server.django` or `server.gin` sits in `backend/`, and the root scripts call into each side. See [Full-stack workspace](fullstack-architecture.md).

## Backend composition

Each stack module supplies the layout and its production baseline: the composition root, typed config, platform adapters (PostgreSQL among them), the HTTP layer with health probes under `/api/v1`, the OpenAPI contract, the image and CI (`infra.compose` adds Compose). Auth and capability modules layer behaviour on at the anchors, and `foundation.core` writes the architecture record and the agent files last:

```mermaid
flowchart TD
    Stack[server.express / server.django / server.gin, PostgreSQL included] --> Auth{auth}
    Auth -->|jwt| JWT[auth.jwt]
    Auth -->|clerk| Clerk[auth.clerk, Express]
    Auth -->|supabase| Supabase[auth.supabase, Express]
    Auth -->|none| None[No auth module]
    JWT --> Caps[capability modules in canonical order]
    Clerk --> Caps
    Supabase --> Caps
    None --> Caps
    Caps --> Infra[infra.compose, + Kubernetes, + Terraform]
    Infra --> Foundation[foundation.core]
```

## What a shape cannot do

Praxis generates web projects only: no mobile or desktop apps. The server stacks are Express, Django and Gin with PostgreSQL, the serverless platforms Convex and Supabase, and the frontends Next.js, Vite, Vue, Astro and Angular. It writes the architecture and a starter page, not your product.

Every server backend has PostgreSQL. A 1.x configuration with MongoDB or no database reads as PostgreSQL, and Memcached as the redis-cache capability, each with a notice ([Migration from 1.x](migration-from-1x.md)).

## Deployment modules

Deployment targets are independent modules and may be combined when compatible:

- `deployment.vercel` contributes frontend deployment configuration.
- `deployment.netlify` writes `netlify.toml` at the repository root for every frontend framework; like Vercel it requires a frontend. The publish directory is the framework's build output: `.next` for Next.js, which Netlify serves through its OpenNext adapter, declared as `[[plugins]] package = "@netlify/plugin-nextjs"` without a version (Netlify installs it from its plugin directory, so `package.json` does not list it); `dist` for Vite, Vue and Astro (static output); and `dist/app/browser` for Angular (the `app` project in `angular.json`, which sets no `outputPath`). Netlify adds the Next.js adapter by itself only to sites created in its UI, so the file declares it for every Next.js project, frontend-only and full-stack. Vite, Vue and Angular get a single-page fallback (`/*` to `/index.html`, status 200, not forced, so existing files win); Next.js and Astro need none. `NODE_VERSION` is `24`, the Node.js major of the generated CI. In a full-stack workspace `base = "frontend"`: Netlify installs and builds in `frontend/`, and every package manager installs the whole workspace from the root lockfile from there. Netlify's package directory can be set only in its UI (the `netlify.toml` schema has no such key), so the file uses the base directory alone, which a root `netlify.toml` sets without any UI step.
- Netlify runs its own dependency install before the build command and has no setting to skip it, so `netlify.toml` steers that install with Netlify's variables. pnpm and Bun: `PNPM_FLAGS` and `BUN_FLAGS` are `--frozen-lockfile`, so Netlify's install is the frozen one. npm has no frozen `install`: `NPM_FLAGS = "--dry-run"` makes Netlify's `npm install` write nothing, and the build command starts with `npm ci`. Yarn: `YARN_FLAGS = "--frozen-lockfile --no-ignore-optional"`. Netlify documents `--ignore-optional` among its default Yarn flags, which drops the native binaries the build tools load, and Yarn 1.22 does not let a later `--no-ignore-optional` undo it, so the build command starts with `yarn install --frozen-lockfile --check-files`, which restores any file `yarn.lock` pins that is missing. The pin: `NPM_VERSION` and `BUN_VERSION` are the pinned releases, which Netlify installs; for pnpm and Yarn, Netlify enables Corepack (Node.js 24 ships it) and Corepack runs the release `packageManager` names; `engines` and npm's `engine-strict` refuse another major, as everywhere else.
- `deployment.railway` and `deployment.render` require a backend. In an Express full-stack workspace both build from the repository root, where the lockfile and install policy live, and filter their build, start and pre-deploy commands to the backend workspace; they redeploy only when `backend/` or a root install file changes. Beside a Django or Gin backend they build from `backend/` (see [Full-stack architecture](fullstack-architecture.md#deployment)).
- `deployment.railway` writes Railway Infrastructure as Code, `.railway/railway.ts` (`railway config plan` / `railway config apply`), because Railway no longer accepts `railway.json` for new services. It declares a managed `postgres` database, wires `DATABASE_URL` to it and runs the stack's migrations as the pre-deploy command (`migrate`, `prisma migrate deploy`, on Express), with `/api/v1/health/ready` as the health check; with redis-cache, background-jobs or scheduled-jobs it also declares Redis, a worker and a scheduler. Every other backend variable is listed with `preserve()`, so Railway keeps the value set in its dashboard.
- `deployment.render` writes a `render.yaml` Blueprint. It adds a managed database (private network only), `DATABASE_URL` from its connection string and `migrate` as `preDeployCommand`, a Key Value instance, a worker and a scheduler when the capabilities need them; the other backend variables are `sync: false`, so Render asks for them when the Blueprint is created. Render runs `preDeployCommand` only on paid instance types, and the Blueprint sets no `plan`, so Render proposes paid ones; with `plan: free` its validator rejects `preDeployCommand`. For the free type, add `plan: free`, remove `preDeployCommand` and run the command the comment names from a shell after each schema change.
- Railway and Render host every server stack: Express from the workspace root, Django from its production image and Gin with native Go builds, each with its own migration command before a deploy goes live ([Full-stack architecture](fullstack-architecture.md#deployment) has the table). Railway for a Django or Gin backend on its own is refused with the reason: choose Render or Docker, or a full-stack project.
- `vercel.json`, `netlify.toml`, `.railway/railway.ts`, `render.yaml` and the Dockerfiles run the package manager chosen for the project, not a hard-coded `npm`, and install from the lockfile: `vercel.json`'s `installCommand` and `render.yaml`'s `buildCommand` use the same frozen install as CI and Docker, Railpack installs pnpm, Yarn and Bun with a frozen lockfile and is told to use `npm ci` for npm (`RAILPACK_NODE_NPM_INSTALL`). Railpack and Vercel read `packageManager`, so pnpm needs no extra setting. If a Vercel build does not use the pinned Yarn release, set `ENABLE_EXPERIMENTAL_COREPACK=1` in the project's environment variables (without Corepack, Vercel picks npm by Node.js version). On Render, npm is the one bundled with the service's Node.js version, pnpm 10 and later switch themselves to the pinned release, Yarn is Render's preinstalled 1.x, and `BUN_VERSION` pins Bun. With npm's `engine-strict`, an npm of another major on a platform stops the install with a message naming the required major. A Bun project's root `preinstall` script does the same for a Bun of another major than `engines.bun` (Bun itself ignores `packageManager` and `engines`); `render.yaml`'s `BUN_VERSION` installs the pinned release, and a filtered `bun install --filter`, as a full-stack `render.yaml` runs, skips the root script.
- `deployment.docker` adds the frontend's image and Compose service to a frontend-only project; in a full-stack server project `infra.compose` already adds them. The backend image is the stack's own `Dockerfile`, and the Compose file comes from `infra.compose`. In a full-stack server project Docker is one choice for both sides. Beside a serverless backend it is not available yet in this build.

Deployment modules consume the same configuration selectors as application modules; they do not rediscover the project by scanning files.

## Example: full-stack Next.js + Express + PostgreSQL + Redis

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
- Manifests: [`cli/templates/server.express/`](../cli/templates/server.express/), [`cli/templates/foundation.core/`](../cli/templates/foundation.core/), [`cli/templates/deployment.docker/`](../cli/templates/deployment.docker/), [`cli/templates/deployment.netlify/`](../cli/templates/deployment.netlify/)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts); Netlify: [`cli/tests/generator/netlify.test.ts`](../cli/tests/generator/netlify.test.ts)
