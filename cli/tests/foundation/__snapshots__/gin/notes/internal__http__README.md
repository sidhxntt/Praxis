# internal/http/ — http layer

The Gin engine, middleware, error mapping to the envelope, and the health handlers. No business logic.

Belongs here:

- server.go (engine and middleware), errors.go, health.go.

Does not belong here:

- Feature handlers (they belong in internal/modules/<feature>/handler.go).
- Imports from modules.

Imports and generators:

- May import: config, platform, generated
- Imported by: root, modules
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-http`.
