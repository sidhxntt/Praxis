# backend/core/http/ — http layer

Middleware, the DRF exception handler that writes the error envelope, and the health views. No business logic.

Belongs here:

- Middleware, errors.py (exception handler), health.py.

Does not belong here:

- Feature views (they belong in modules/<feature>/views.py).
- Imports from modules.

Imports and generators:

- May import: config, platform
- Imported by: root, tooling, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-http`.
