# src/modules

Feature code lives here, one folder per feature. Everything else in `src/` is foundation: it serves the modules and never imports them.

## A module

```text
src/modules/<feature>/
├── index.ts        public entry: the router factory and the service functions other modules may call
├── routes.ts       transport only: parse and validate the request, call the service, map the result
├── service.ts      business logic; pure where it can be
├── repository.ts   data access only (the Prisma client from src/platform/database.ts)
├── schemas.ts      zod request and response schemas
├── errors.ts       the feature's errors, extending AppError from src/http/errors.ts
├── jobs.ts         background tasks the feature owns (when background jobs are selected)
└── <feature>.test.ts
```

Mount the router in `src/http/router.ts` at its `routes` anchor, and describe every route in `openapi/openapi.yaml` in the same change; `test/contract/openapi.test.ts` fails when the two disagree.

## Rules (checked by `{{packageManager}} run arch`, see `.dependency-cruiser.cjs`)

- `routes.ts → service.ts → repository.ts`, never the reverse. Routes never touch the database.
- Another module is imported only through its `index.ts`, never its repository or internals.
- A module may import `src/config`, `src/platform`, other modules' `index.ts` and the HTTP contract helpers (`src/http/errors.ts`, `validation.ts`, `pagination.ts`).
- Only `src/server.ts` reads `process.env` (ESLint enforces it); a module receives configuration.

## Adding one

Where your Praxis version has the feature generators, `praxiflow add resource <name> --fields "title:string,price:int"` writes the whole folder, the Prisma model and migration, the OpenAPI entries and the router registration. Otherwise, or for what the generators do not cover, write the module by hand in the same shape.
