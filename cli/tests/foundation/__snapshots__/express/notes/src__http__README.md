# src/http/ — http layer

Middleware stack, error mapping to the error envelope, and the health endpoints. No business logic.

Belongs here:

- Middleware (request id, access log, security headers, CORS, limits, rate limit, idempotency, auth).
- The AppError hierarchy and the error handler.
- /api/v1/health/{live,ready,startup}.

Does not belong here:

- Feature routes (they belong in src/modules/<feature>/routes.ts).
- Imports from modules: router.ts, the one file that mounts them, belongs to the composition root.

Imports and generators:

- May import: config, platform
- Imported by: root, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-http`.
