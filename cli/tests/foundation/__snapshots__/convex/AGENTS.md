# AGENTS.md — shop

Instructions for coding agents (and people) working in this repository. Praxis 2.0.0 wrote this file from `praxis.architecture.json`, the machine-readable architecture record. `npx praxiflow@2.0.0 sync` rewrites it when the record changes and leaves it alone once you edit it by hand (`npx praxiflow@2.0.0 sync --force` rewrites it anyway). `ARCHITECTURE.md` explains the layout.

## Before you finish

- Run `npx praxiflow@2.0.0 verify` and fix every finding; each one names the rule, the file, the line and the fix.
- Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.
- Unsure where a file goes or what it may import? Run `npx praxiflow@2.0.0 explain <path>` (add `--json` for a machine-readable answer).
- `npx praxiflow@2.0.0 status` shows drift, stale agent files and the command to run next.

## Stack

- Backend: Convex (serverless architecture)
- Frontend: in `frontend/`
- Capabilities: `scheduled-jobs`
- Features: `tasks`
- Node package manager: pnpm for every Node command; do not add another package manager's lockfile.

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `pnpm run dev` | Start the development server (or the local platform stack) with reload |
| `pnpm run test` | Run the tests |
| `pnpm run lint` | Lint |
| `pnpm run typecheck` | Type check |
| `pnpm run types` | Regenerate the generated types (CI fails when they are stale) |
| `pnpm run deploy:check` | Dry-run the deploy: login, pending migrations, missing secrets; changes nothing |
| `pnpm run deploy` | Deploy in the fixed order (CI runs this on main) |
| `npx praxiflow@2.0.0 verify` | Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish |

## Generators

| Command | Writes |
| --- | --- |
| `npx praxiflow@2.0.0 add resource <name> [--fields "title:string,price:number"]` | the table and its indexes in schema.ts, <name>/{queries,mutations,internal,handler}.ts, handler.test.ts (owner CRUD, stranger refused, unauthenticated refused) and the record's features |
| `npx praxiflow@2.0.0 add function <feature> <name> --auth user\|webhook\|public\|operator [--kind query\|mutation\|action\|http]` | the function with its @praxis:auth marker, validators and auth helper, its handler function, a test and its env names in .env.example |
| `npx praxiflow@2.0.0 add internal <feature> <name>` | an internal function and a test that clients cannot reach it |
| `npx praxiflow@2.0.0 add job <feature> <name> --schedule "0 3 * * *"` | an internal function and its crons.ts entry |
| `npx praxiflow@2.0.0 add migration <name>` | a convex/CHANGES.md entry and a migration function stub |

## Layers

| Layer | Paths | May import |
| --- | --- | --- |
| `generated` | `convex/_generated/**` | nothing outside itself |
| `shared` | `convex/_shared/**` | generated |
| `schema` | `convex/schema.ts` | shared |
| `config` | `convex/auth.config.ts`, `convex/convex.config.ts` | nothing outside itself |
| `http` | `convex/http.ts` | generated, shared, modules through public entries (handler.ts) |
| `crons` | `convex/crons.ts` | generated |
| `modules` | `convex/*/**/*` | generated, shared, schema, other features through their public entry (handler.ts) |
| `tests` | `tests/**`, `convex/test.setup.ts` | anything |

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `convex/<feature>/` and has its own `handler.ts`.
- Another feature is imported only through `handler.ts`; never its `queries.ts`, `mutations.ts`, `actions.ts` or `internal.ts`.
- Call order inside a feature: `queries.ts` / `mutations.ts` / `actions.ts` / `internal.ts` → `handler.ts`. A file imports only the next stage, never an earlier one and never one further down.
- Data access (`ctx.db`) happens only in `handler.ts`.
- Every feature has a test (`**/*.test.ts`).
- Only `convex/_shared/config.ts`, `convex/auth.config.ts` and `convex/convex.config.ts` read the environment; everything else receives config.
- `generated`, `shared`, `schema`, `config` and `crons` never import from `modules`.
- Every public function, action and HTTP route carries a `// @praxis:auth <mode>` comment directly above it (user, webhook, operator, or public with a reason).
- Public functions validate args and returns, call the auth helper first (requireUser(ctx)), and never trust a user id from args.
- Derived rows are written by the same mutation; actions change state only through internal mutations.
- Every table has an index for every query path; no unindexed .filter scans.

## Contracts

| Contract | Path |
| --- | --- |
| schema | `convex/schema.ts` |
| api | `convex/_generated/api.d.ts` |
| changes | `convex/CHANGES.md` |

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

| File | Anchors |
| --- | --- |
| `convex/schema.ts` | `@praxis:tables` |
| `convex/http.ts` | `@praxis:routes` |
| `convex/crons.ts` | `@praxis:crons` |
| `convex/convex.config.ts` | `@praxis:env` |

## Enforcement

- eslint (@convex-dev/eslint-plugin 6.0.1) checks the layer rules; config: `eslint.architecture.mjs`, written from `praxis.architecture.json`. Run `pnpm run lint`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, public functions without an @praxis:auth marker, the helper it names or args and returns validators, and the database (ctx.db) outside handler.ts, and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Folder notes

Each of these folders has a `README.md` saying what belongs there:

- `convex/README.md`: modules layer
- `convex/_shared/README.md`: shared layer

## Design and agent workflow

Praxis added a design and agent kit. Skills live in `.claude/skills/`, where Claude Code loads them; other agents can read the same SKILL.md files.

- UI work (pages, sections, components, redesigns): follow `.claude/skills/web-design`. It starts from `frontend/DESIGN.md`.
- Adding a page: keep its title, description, the sitemap and llms.txt in step. The public pages are listed in `frontend/site.json`, where the project has it; leave private and utility pages out.
- Design decisions go in `frontend/DESIGN.md`: the product, its look, the colour, type and motion tokens, and the decision log. Change it in the same change as the UI.
- Brand identity (name, words, logo, colour, type): `.claude/skills/brand`.
- Motion craft and 3D: `web-motion` and `threejs`, also in `.claude/skills/`.
- Guides for working with agents (writing tasks, context, parallel work, security, payments and more): `docs/agents/README.md`.

## Changing the architecture

- Change `praxis.architecture.json` deliberately, then run `npx praxiflow@2.0.0 sync` to rewrite these files and the enforcement config.
- Record why in `docs/decisions/`: copy `docs/decisions/template.md` to the next number.
