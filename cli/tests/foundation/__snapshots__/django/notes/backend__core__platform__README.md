# backend/core/platform/ — platform layer

Adapters to the outside world (database helpers, cache, locks, idempotency, logging, telemetry) and the lifecycle registry. No business logic.

Belongs here:

- One adapter module per external system.
- lifecycle.py: start in order, stop in reverse.

Does not belong here:

- Business rules.
- Imports from modules or core.http.

Imports and generators:

- May import: config
- Imported by: root, http, tooling, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-platform`.
