# Standard fullstack architecture

A Standard fullstack output is a workspace containing independent frontend and Express backend packages.

```text
package.json
praxis.config.json
frontend/
  package.json
  ...framework-native source
backend/
  package.json
  src/server.ts|js
  ...selected integrations
.github/             # CI workflow and Dependabot for both packages
docker-compose.yml   # when Docker is selected
```

`base.workspace` establishes package boundaries and root scripts. Manifest scope mapping sends frontend contributions to `frontend/`, backend contributions to `backend/`, and shared deployment artifacts to the root.

```mermaid
flowchart LR
    Browser --> Frontend
    Frontend -->|HTTP API| Backend[Express backend]
    Backend --> DB[(optional database)]
    Backend --> Cache[(optional cache)]
    Compose[optional Docker Compose] --> Frontend
    Compose --> Backend
    Compose --> DB
    Compose --> Cache
```

The packages do not import each other's source. Environment configuration defines the API boundary. Local root scripts coordinate package-manager workspaces, while each package retains its own build/runtime scripts. The root `lint`, `test` and `build` scripts run the frontend's then the backend's, and the root `.github/workflows/ci.yml` runs exactly those after one workspace install.

## The API link

| Piece | Where | Default |
| --- | --- | --- |
| Root `dev` script | `package.json`, runs `dev:backend` and `dev:frontend` with `concurrently` | both apps |
| Backend port | `backend/.env.example` `PORT` | 4000 |
| Frontend port | framework default | Next.js 3000, Vite and Vue 5173, Astro 4321, Angular 4200 |
| API address | `frontend/.env.example`: `NEXT_PUBLIC_API_URL`, `VITE_API_URL` (Vite, Vue) or `PUBLIC_API_URL` (Astro); Angular keeps `API_URL` in `src/app/api.ts` | `http://localhost:4000` |
| CORS | `backend/.env.example` `CORS_ORIGIN`, read by the `cors` middleware | the frontend dev server origin |
| Typed example call | `lib/api.*` (Next.js), `src/lib/api.*` (Vite, Vue, Astro), `src/app/api.ts` (Angular): `apiFetch` and `getHealth()` | Next.js also gets an `/status` page that renders the backend health |

## Docker images

With Docker selected, both images build from the repository root (`context: .`, `dockerfile: backend/Dockerfile.backend` and `frontend/Dockerfile.frontend`), because the workspace's lockfile and install policy (`package.json` overrides, or `pnpm-workspace.yaml`) live there. Each Dockerfile copies the root manifest, the lockfile and every member's `package.json`, stops with a clear message when the lockfile was never committed, and installs with a frozen lockfile: `npm ci --workspace <package>`, `pnpm install --frozen-lockfile --filter ./<package>`, `bun install --frozen-lockfile --filter ./<package>`, or, for Yarn 1, which has no filtered install, `yarn install --frozen-lockfile` with only the target workspace's `package.json` copied, so Yarn installs that workspace and the root alone. Yarn 1's frozen install checks only the root `package.json` against `yarn.lock` (a Yarn 1 defect), so before installing, a Yarn image checks that `yarn.lock` has an entry for every dependency of its workspace, and CI runs `yarn check --integrity` after its install, which fails when `yarn.lock` does not match every workspace. Build either image alone with `docker build -f backend/Dockerfile.backend .` from the root.

## Deployment from the workspace root

The root `package.json` pins the package manager (`packageManager`, `engines`; see [Manifest composition system](manifest-system.md#package-contributions)), and every deploy file installs from the root lockfile. Vercel hosts the frontend: `frontend/vercel.json` sets `installCommand` to the frozen install, which run from `frontend/` installs the workspace from the root lockfile. Netlify can host it too: the root `netlify.toml` sets `base = "frontend"`, so Netlify runs its install and the build command in `frontend/`, where each package manager installs the whole workspace from the root lockfile and the command builds the frontend alone; `publish` is relative to `frontend/`. A Next.js frontend also declares Netlify's OpenNext adapter (`@netlify/plugin-nextjs`) in `netlify.toml`; with it, a full-stack Next.js + pnpm project deployed from GitHub with this layout, and no package directory set on the site, served its pages through one function. Railway and Render host the backend and build from the repository root rather than from `backend/`, so the lockfile, `.npmrc` and install policy apply. Their build, start and pre-deploy commands select the backend workspace: `npm run --workspace backend`, `pnpm --filter ./backend run`, `yarn workspace <name>-backend run`, or `bun run --cwd backend` (`bun run --filter` does not pass `SIGTERM` on to the server). Railway's `watchPatterns` and Render's `buildFilter.paths` list `backend/**` and the root install files (`package.json`, the lockfile, `.npmrc`, and `pnpm-workspace.yaml` for pnpm), so a frontend-only change does not redeploy the API. A Bun project's `render.yaml` sets `BUN_VERSION` to the pinned release. These commands were run against real installs on all four package managers (Vercel's install from `frontend/`; Render's build and start from the root, with `/health` answering and the server stopping on `SIGTERM`); no project was deployed to Vercel, Railway or Render.

These files come from `server.express` overlays and env entries selected with `projectType: "fullstack"` and the frontend framework, so frontend-only and backend-only projects do not receive them. Every API path is under `/api/v1`, and the clients' `getHealth()` calls `/api/v1/health/live`. A backend-only project gets an empty `CORS_ORIGIN`. The root `package.json` also has `verify` (`npx praxiflow@<version> verify`) and `api:client` (`praxiflow client backend/openapi/openapi.yaml` into the frontend's client folder).

## Extension rules

- Put browser code and public environment variables under `frontend/`.
- Put secrets, persistence, auth middleware, and cache clients under `backend/`.
- Keep cross-boundary contracts explicit through HTTP schemas rather than shared runtime imports.
- If Docker is selected, update health/dependency behavior together with application lifecycle behavior.

## Authoritative sources and tests

- Workspace module: [`cli/templates/base.workspace/`](../cli/templates/base.workspace/)
- API link: [`cli/templates/server.express/`](../cli/templates/server.express/) (`files/frontend/*`) and [`cli/tests/generator/flowBackend.test.ts`](../cli/tests/generator/flowBackend.test.ts)
- Resolver scope: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Composer scope mapping: [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
