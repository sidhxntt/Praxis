# supabase/migrations/ — migrations layer

Forward-only, timestamped SQL migrations: the data contract. Every table enables RLS in the migration that creates it.

Belongs here:

- Tables, constraints, indexes, RLS policies, grants, RPCs, triggers, buckets.

Does not belong here:

- Editing a migration that may have been applied: add a new one.

Imports and generators:

- May import: nothing outside itself
- Imported by: tests, tooling
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:text,price:numeric"]`, `npx praxiflow@2.0.0 add rpc <name> --role authenticated|service_role`, `npx praxiflow@2.0.0 add job <name> --schedule "0 3 * * *"`, `npx praxiflow@2.0.0 add migration <name>`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-migrations`.
