# src/modules/ — modules layer

Feature slices. Each owns its routes, service, repository, schemas, errors, jobs and tests, and exposes a public entry (index.ts).

Belongs here:

- One folder per feature: routes.ts → service.ts → repository.ts, plus schemas.ts, errors.ts, jobs.ts and tests.
- index.ts: the only file other modules may import.

Does not belong here:

- Importing another module's files other than its index.ts.
- Database access outside repository.ts.
- Reading process.env.

Imports and generators:

- May import: config, platform, http, other features through their public entry (index.ts)
- Imported by: root, jobs (public entry only), tests
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`, `npx praxiflow@2.0.0 add job <module> <name> [--schedule "0 3 * * *"]`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-modules`.
