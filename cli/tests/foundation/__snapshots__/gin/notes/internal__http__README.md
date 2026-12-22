# internal/http/ — http layer

The Gin engine, middleware (request ID, access log, security headers, CORS, rate limits, body limit, Idempotency-Key), the error envelope and the health probes. No business logic.

Belongs here:

- server.go (the engine and middleware order), errors.go (the envelope), health.go, validation.go, pagination.go.

Does not belong here:

- Feature handlers (they belong in internal/modules/<feature>/handler.go).
- Imports from modules: cmd/api mounts them.

Imports and generators:

- May import: config, platform
- Imported by: root, modules
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-http`.
