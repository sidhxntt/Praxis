# internal/platform/ — platform layer

Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency), one package each under internal/platform/<adapter>, and the lifecycle (ordered Start/Stop with a context). No business logic.

Belongs here:

- One package per external system with Name, Start and Stop.
- internal/platform/lifecycle: start in order, stop in reverse, each within a timeout.

Does not belong here:

- Business rules or feature types.
- Imports from modules or http.

Imports and generators:

- May import: config
- Imported by: root, http, modules, jobs
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-platform`.
