# src/platform

Adapters to the outside world: the logger, the database, advisory locks, the idempotency store, and the cache, queue, mailer or storage clients that capabilities add. No business logic.

- An adapter that holds a connection is a lifecycle component (`start()` and `stop()`, see `lifecycle.ts`) registered in `src/server.ts` at the `platform` anchor. Components start in registration order and stop in reverse.
- Adapters receive their configuration from `src/config`; they never read `process.env`.
- Platform code may import `src/config` only. It never imports `src/http`, `src/modules` or `src/jobs`.
