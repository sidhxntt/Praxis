# tests/

Run everything with `npm test` (Vitest). Function tests live beside their
feature (`convex/<feature>/handler.test.ts`); this folder holds the suites
that lock down the foundation.

| File | Locks down |
|---|---|
| `foundation.test.ts` | every table is private or owned by a feature whose tests cover success, unauthenticated and another user for each public function; every public function has a `@praxis:auth` marker and `args`/`returns` validators; every HTTP route has a marker; only `handler.ts` files and the two foundation stores reach the database (`.db`, `["db"]` or a destructured `{ db }`, whatever the context is called); the private tables are touched only by foundation code and are unreachable from clients; the limiter allows exactly `limit` per window; an idempotent replay returns the first result and a changed request conflicts; expired rows are cleaned up; `/health` and the webhook answer with the shared error envelope |
| `shared.test.ts` | the `_shared/` helpers: webhook secret and Standard Webhooks verification, operator auth, the error envelope and its statuses, CORS, body checks, log redaction |
| `architecture-rules.test.ts` | every ESLint architecture rule passes the template's own patterns and fails on a deliberately bad example; the database rules are also run with type information against the real `convex/_generated` types, so a helper or parameter that hands out a database value is caught too |

The tests run in the edge runtime with convex-test, an in-memory Convex
backend: no deployment, network or Docker needed. `vitest.config.mts` sets
test-only placeholders for the declared environment variables; provider calls
are stubbed through `fetch`.

`scripts/local-backend-check.sh` (CI, or `npm run verify -- --runtime` on a
clean checkout) adds the runtime check: a real local backend accepts the
push and answers `/health`.

When you add a table, add a feature whose `handler.test.ts` has a
`describe("<feature>.<file>.<function>")` block per public function with a
success test, an `unauthenticated` test and an `another user` test; the
foundation suite fails until it does. `praxiflow add resource` writes them.
