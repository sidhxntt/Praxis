# backend/core/http/ — http layer

Middleware (request ID, access log, security headers, rate limits, body limit, Idempotency-Key), the error envelope (errors.py), cursor pagination and the health probes. No business logic.

Belongs here:

- middleware.py, errors.py (AppError and the DRF exception handler), pagination.py, health.py.

Does not belong here:

- Feature views (they belong in modules/<feature>/views.py).
- Imports from modules.

Imports and generators:

- May import: config, platform
- Imported by: root, tooling, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-http`.
