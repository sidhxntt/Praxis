# supabase/functions/_shared/ — shared layer

Code every Edge Function may import: typed config, HTTP helpers and the error envelope, auth verifiers, the two clients, logging, the rate limiter and idempotency. Nothing here imports a function.

Belongs here:

- config.ts, http.ts, auth.ts, clients.ts, observability.ts, rate_limit.ts, idempotency.ts.

Does not belong here:

- Function-specific logic.
- Imports from a function folder.

Imports and generators:

- May import: nothing outside itself
- Imported by: functions, tests, tooling
- No generator writes here; follow the patterns of the files beside this note.

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-shared`.
