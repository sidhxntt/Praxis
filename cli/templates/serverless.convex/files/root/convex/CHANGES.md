# Data contract changes

Convex has no SQL migrations: `convex/schema.ts` is the contract, and a push
is refused when existing documents do not match it. Record every change to a
table's shape here, newest first, so the history of the data contract stays
readable. `praxiflow add migration <name>` writes an entry and, for a breaking
change, a migration function in `<feature>/internal.ts`.

Each entry says:

- **What** changed (tables, fields, indexes).
- **Why**.
- **Breaking?** If existing documents no longer match, the migration function
  that rewrites them and the order: widen the schema (optional field or
  union) → deploy → run the migration (`npx convex run <feature>/internal:<name>`)
  → narrow the schema → deploy.
- **Rollback**: how to undo it.

## 0001 — foundation and notes

- **What:** `rateLimits` and `idempotencyKeys` (private foundation tables) and
  `notes` (the example feature), with their indexes.
- **Why:** the project's starting contract.
- **Breaking?** No: new tables.
- **Rollback:** remove the tables from `schema.ts` after deleting their
  documents.
