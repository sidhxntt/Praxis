# src/jobs

Entry points for work that runs outside a request: `worker.ts` (background jobs) and `scheduler.ts` (scheduled jobs). They are empty until the `background-jobs` or `scheduled-jobs` capability is added, which writes them here.

- A job's logic belongs to the module that owns it (`src/modules/<feature>/jobs.ts`); this folder only starts the runtimes and registers the modules' jobs.
- Jobs may import `src/config`, `src/platform` and modules' `index.ts`, never a module's internals.
- A job that only one instance may run at a time takes a PostgreSQL advisory lock (`createAdvisoryLocks` in `src/platform/locks.ts`).
- Workers stop during shutdown after the HTTP server has drained (the `shutdown` anchor in `src/server.ts`).
