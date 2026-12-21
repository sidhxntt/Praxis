# convex/ — modules layer

Feature folders: queries, mutations and actions (transport), internal functions (the service-role surface), handler.ts (the only data access) and tests.

Belongs here:

- queries.ts, mutations.ts, actions.ts, internal.ts → handler.ts, and handler.test.ts.

Does not belong here:

- ctx.db outside handler.ts.
- Importing another feature's files other than its handler.ts.
- Public functions without validators, an @praxis:auth marker and an auth helper call.

Imports and generators:

- May import: generated, shared, schema, other features through their public entry (handler.ts)
- Imported by: http (public entry only), tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:number"]`, `npx praxiflow@2.0.0 add function <feature> <name> --auth user|webhook|public|operator [--kind query|mutation|action|http]`, `npx praxiflow@2.0.0 add internal <feature> <name>`, `npx praxiflow@2.0.0 add job <feature> <name> --schedule "0 3 * * *"`, `npx praxiflow@2.0.0 add migration <name>`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-modules`.
