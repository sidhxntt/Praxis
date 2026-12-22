# internal/modules/ — modules layer

Feature slices, one Go package each: handler (transport), service (business logic), repository (data access), DTOs, errors, jobs and tests. Other modules use only its exported identifiers.

Belongs here:

- handler.go → service.go → repository.go, plus dto.go, errors.go, jobs.go and *_test.go.
- module.go: Register (the routes) and the exported service API other modules may call.

Does not belong here:

- Queries outside repository.go.
- Exporting repository types: other modules call the exported service API.
- os.Getenv.

Imports and generators:

- May import: config, platform, http, other features through their public entry
- Imported by: root, jobs (public entry only)
- Generators: `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]`, `npx praxiflow@2.0.0 add endpoint <module> <METHOD> <path>`

Run `npx praxiflow@2.0.0 explain <path>` for the rules of any file. Praxis wrote this note from `praxis.architecture.json`; `praxiflow sync` keeps it current. Details: `ARCHITECTURE.md#layer-modules`.
