# src/platform/ — platform layer

Adapters to the outside world (database, cache, queue, mailer, storage, logger, locks, idempotency). Each has start() and stop() and registers with the lifecycle. No business logic.

Belongs here:

- One adapter per external system, with start() and stop().
- The lifecycle registry (start in order, stop in reverse).

Does not belong here:

- Business rules or feature types.
- Imports from modules, http or jobs.

Imports and generators:

- May import: config
- Imported by: root, http, modules, jobs, db, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-platform`.
