# backend/core/platform/ — platform layer

Adapters to the outside world (database, locks, idempotency, logging, cache, queue, mailer, storage, telemetry) and the lifecycle registry. Each adapter has start() and stop(). No business logic.

Belongs here:

- One adapter module per external system, with start() and stop().
- lifecycle.py: start in order, stop in reverse, memoised, with a time limit.

Does not belong here:

- Business rules or feature types.
- Imports from modules or core.http.

Imports and generators:

- May import: config
- Imported by: root, http, tooling, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-platform`.
