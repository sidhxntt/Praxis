# Baselines

A day-two task starts from a repository that already has the feature it is
about. The baseline is that starting state, and the agent sees all of it. There
is one baseline per arm shape, so every arm starts from the same contract:

| Shape | Arms | What the baseline is |
|---|---|---|
| `bare` | A (bare), B (generic starter) | a dependency-free Node application built on the kit in [`../tasks/_shared/bare-kit`](../tasks/_shared/bare-kit): `src/server.js`, `src/http.js`, `src/store.js`, `src/auth.js`, plus the feature in `src/features/`. |
| `praxis` | C (Praxis), D (Praxis without agent context) | a feature module in `src/modules/<feature>/`, mounted at the `@praxis:routes` anchor of `src/http/router.ts`. Sign-up, sign-in and `GET /api/v1/me` come from the project's own `auth` module, so the baseline only adds the feature. |

Both shapes answer the same paths with the same status codes and the same
response fields. The hidden tests assert that contract and nothing else: never
an error-envelope shape, never a folder layout, never a dependency. A reference
or broken solution is an overlay on top of the baseline
([`../runner/src/overlay.mjs`](../runner/src/overlay.mjs)).

`orders` is the only baseline today. It gives an authenticated orders API:
create, list, read, update the status, delete, and a public `GET
/api/v1/orders/stats`. The eight day-two tasks and the `seq-orders` sequence
all start from it.
