# supabase/functions/ — functions layer

Edge Functions (Deno), one folder each: index.ts (transport and wiring), handler.ts (logic with injected dependencies), handler_test.ts and deno.json.

Belongs here:

- index.ts → handler.ts, handler_test.ts, deno.json.

Does not belong here:

- Importing another function's files.
- Reading Deno.env outside _shared/config.ts.
- A second authorization model: the database (RLS) is the authority.

Imports and generators:

- May import: shared
- Imported by: tests, tooling
- Generators: `npx praxiflow@2.0.0 add function <name> --auth user|webhook|hook|public|operator`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-functions`.
