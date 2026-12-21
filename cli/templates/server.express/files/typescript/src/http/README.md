# src/http

The HTTP foundation: middleware, the error envelope, the health probes, the listener and the `/api/v1` router. No business logic.

- `errors.ts`, `validation.ts` and `pagination.ts` are the HTTP contract that modules use: throw an `AppError`, parse with a zod schema, return `{ items, nextCursor }`.
- `router.ts` mounts each module's router at its `routes` anchor. It is the only file here that imports modules, and only their `index.ts`.
- Middleware order is set in `src/app.ts`; capability middleware is added in `src/server.ts` at the `middleware` anchor.
- HTTP code may import `src/config` and `src/platform`. It never reads `process.env`.
