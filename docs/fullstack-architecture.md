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

## Extension rules

- Put browser code and public environment variables under `frontend/`.
- Put secrets, persistence, auth middleware, and cache clients under `backend/`.
- Keep cross-boundary contracts explicit through HTTP schemas rather than shared runtime imports.
- If Docker is selected, update health/dependency behavior together with application lifecycle behavior.

## Authoritative sources and tests

- Workspace module: [`cli/templates/base.workspace/`](../cli/templates/base.workspace/)
- Resolver scope: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Composer scope mapping: [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts)
- Matrix tests: [`cli/tests/generator/matrix.test.ts`](../cli/tests/generator/matrix.test.ts)
