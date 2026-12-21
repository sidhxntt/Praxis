# convex/_shared/ — shared layer

Code every feature may import: typed config, the error envelope, auth helpers, logging, the rate limiter and idempotency. Nothing here imports a feature.

Belongs here:

- config.ts, http.ts, auth.ts, errors.ts, observability.ts, rateLimit.ts, idempotency.ts.

Does not belong here:

- Feature logic.
- Imports from a feature folder.

Imports and generators:

- May import: generated
- Imported by: schema, http, modules, tests
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-shared`.
