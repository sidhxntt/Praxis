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

These files come from `backend.express` overlays and env entries selected with `projectType: "fullstack"` and the frontend framework, so frontend-only and backend-only projects do not receive them. A backend-only project gets an empty `CORS_ORIGIN`.

## Extension rules

- Put browser code and public environment variables under `frontend/`.
- Put secrets, persistence, auth middleware, and cache clients under `backend/`.
- Keep cross-boundary contracts explicit through HTTP schemas rather than shared runtime imports.
- If Docker is selected, update health/dependency behavior together with application lifecycle behavior.

## Authoritative sources and tests

- Workspace module: [`cli/templates/base.workspace/`](../cli/templates/base.workspace/)
- API link: [`cli/templates/backend.express/`](../cli/templates/backend.express/) (`files/frontend/*`) and [`cli/tests/generator/flowBackend.test.ts`](../cli/tests/generator/flowBackend.test.ts)
- Resolver scope: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Composer scope mapping: [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
