# AGENTS.md — shop

Instructions for coding agents (and people) working in this repository. Praxis 2.0.0 wrote this file from `praxis.architecture.json`, the machine-readable architecture record. `npx praxiflow@2.0.0 sync` rewrites it when the record changes and leaves it alone once you edit it by hand (`npx praxiflow@2.0.0 sync --force` rewrites it anyway). `ARCHITECTURE.md` explains the layout.

## Before you finish

- Run `npx praxiflow@2.0.0 verify` and fix every finding; each one names the rule, the file, the line and the fix.
- Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.
- Unsure where a file goes or what it may import? Run `npx praxiflow@2.0.0 explain <path>` (add `--json` for a machine-readable answer).
- `npx praxiflow@2.0.0 status` shows drift, stale agent files and the command to run next.

## Stack

- Backend: Supabase (serverless architecture)
- Frontend: in `frontend/`
- Capabilities: `scheduled-jobs`, `object-storage`
- Features: `profiles`
- Node package manager: npm for every Node command; do not add another package manager's lockfile.

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server (or the local platform stack) with reload |
| `npm run test` | Run the tests |
| `npm run lint` | Lint |
| `npm run types` | Regenerate the generated types (CI fails when they are stale) |
| `npm run deploy:check` | Dry-run the deploy: login, pending migrations, missing secrets; changes nothing |
| `npm run deploy` | Deploy in the fixed order (CI runs this on main) |
| `npx praxiflow@2.0.0 verify` | Format, lint, type check, architecture, contracts, doctor, tests and runtime probes: run before you finish |

## Generators

| Command | Writes |
| --- | --- |
| `npx praxiflow@2.0.0 add resource <name> [--fields "title:text,price:numeric"]` | a migration (table, constraints, indexes, RLS on, owner policies with (select auth.uid()), grants, updated_at trigger), a pgTAP suite (owner can CRUD, stranger and anon cannot), regenerated types and the record's features |
| `npx praxiflow@2.0.0 add function <name> --auth user\|webhook\|hook\|public\|operator` | index.ts, handler.ts, handler_test.ts, deno.json, the config.toml block with the matching verify_jwt and a comment, and its env names in .env.example |
| `npx praxiflow@2.0.0 add rpc <name> --role authenticated\|service_role` | a migration with a security definer function, a fixed search_path, the revoke/grant pair and a pgTAP privilege test |
| `npx praxiflow@2.0.0 add job <name> --schedule "0 3 * * *"` | a pg_cron schedule that calls an RPC or a function |
| `npx praxiflow@2.0.0 add migration <name>` | an empty migration with the header (what, why, reversible and how) |

## Layers

| Layer | Paths | May import |
| --- | --- | --- |
| `shared` | `supabase/functions/_shared/**` | nothing outside itself |
| `functions` | `supabase/functions/*/**/*` | shared |
| `migrations` | `supabase/migrations/**` | nothing outside itself |
| `tests` | `supabase/tests/**` | anything |
| `config` | `supabase/config.toml`, `supabase/seed.sql` | nothing outside itself |
| `types` | `types/**` | nothing outside itself |
| `tooling` | `scripts/**` | anything |

A file belongs to the first layer whose paths match it. Details for each layer: `ARCHITECTURE.md`.

## Rules

- Each feature lives in `supabase/functions/<feature>/` and has its own `index.ts`.
- A feature never imports another feature's files.
- Call order inside a feature: `index.ts` → `handler.ts`. A file imports only the next stage, never an earlier one and never one further down.
- Every feature has a test (`**/*_test.ts`).
- Only `supabase/functions/_shared/config.ts` read the environment; everything else receives config.
- `shared`, `migrations`, `config` and `types` never import from `functions`.
- The database mutation is authoritative: derived rows are written by triggers or RPCs in the same transaction.
- Every table enables row level security in the migration that creates it; policies wrap auth.uid() as (select auth.uid()).
- A function with verify_jwt = false calls a verifier from _shared/auth.ts or carries a `// @praxis:public <reason>` marker.
- Never reference the service-role key in frontend code.
- Deploy order is fixed: secrets → migrations (supabase db push) → functions.

## Contracts

| Contract | Path |
| --- | --- |
| migrations | `supabase/migrations` |
| types | `types/database.ts` |
| config | `supabase/config.toml` |
| policyTests | `supabase/tests` |

## Praxis anchors

Generators and `praxiflow add` insert code at these `@praxis:` comments. Keep them; `doctor --architecture` fails when one is missing.

| File | Anchors |
| --- | --- |
| `supabase/config.toml` | `@praxis:functions` |

## Enforcement

- praxiflow doctor --architecture, supabase db lint and pgTAP checks the layer rules; config: `supabase/config.toml`, written from `praxis.architecture.json`. Run `npm run lint`.
- `npx praxiflow@2.0.0 doctor --architecture` adds the checks the tools cannot do: environment reads outside config, features without a public entry or a test, missing anchors, tables without row level security, verify_jwt = false functions without a verifier, the service-role key in frontend code, generated types missing a table, migrations without a header (a warning), and files outside every layer (a warning).
- A violation fails CI with the rule, the file, the line and the fix.

## Folder notes

Each of these folders has a `README.md` saying what belongs there:

- `supabase/migrations/README.md`: migrations layer
- `supabase/functions/README.md`: functions layer
- `supabase/functions/_shared/README.md`: shared layer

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
