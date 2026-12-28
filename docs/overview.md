# What Praxis is

Praxis is **the architecture foundation for agentic development**. It is one CLI, published on npm as `praxiflow`, that generates production-ready projects and keeps their architecture enforced.

## The problem it solves

Coding agents are fast, but they make a different architectural choice on every prompt, and they skip the operational work production needs: health probes, graceful shutdown, idempotency, migrations that run as their own step, a container that installs only from the lockfile, a CI that scans for secrets and vulnerable dependencies. The project runs, but nobody chose its architecture, and it drifts with every change.

Praxis gives a project **one deliberate, documented, production-ready architecture that is enforced over time**. People choose it once. Agents build features inside it: they generate a module with `praxiflow add resource`, check their work with `praxiflow verify`, and read the rules from files Praxis keeps current.

## How it differs

- **Ordinary framework code.** Express, Django, Gin, Convex or Supabase, written in each framework's own idiom. There is no Praxis SDK, no runtime library and no hosted service. The team owns every line.
- **Production-ready from the first commit.** Every backend, server or serverless, gets the full baseline: typed configuration with production guards, structured logs with request IDs, one error envelope, health probes, rate limits, idempotency, migrations in the repository, a hardened container or platform deploy, and a CI with pinned actions and security scans.
- **Enforced after day one.** A machine-readable architecture record (`praxis.architecture.json`) drives the agent files, the feature generators and the stack's own enforcement tool (dependency-cruiser, import-linter, go-arch-lint, ESLint rules, SQL and RLS checks). `verify` and the generated CI fail on a layering violation, a stale agent file or drift from what Praxis wrote.

## The question flow

```text
praxiflow
├─ Project name
├─ What are you building?            full-stack │ backend only │ frontend only
├─ (backend or full-stack) Architecture?
│    ├─ server
│    │    ├─ Language + framework     TypeScript + Express │ Python + Django │ Go + Gin
│    │    ├─ Database                 PostgreSQL (the only server database)
│    │    ├─ Authentication           none │ JWT (built-in) │ Clerk (Express) │ Supabase Auth (Express) (+ social, + fine-grained)
│    │    ├─ Capabilities             grouped, the recommended set pre-ticked
│    │    ├─ Infrastructure           Compose (always) │ + Kubernetes │ + Terraform → AWS │ Azure │ GCP
│    │    └─ Deploy targets           Docker │ Railway │ Render (Railway beside a frontend for Django and Gin)
│    └─ serverless
│         ├─ Platform                 Convex │ Supabase
│         ├─ Authentication           platform auth │ Clerk
│         ├─ Capabilities             only those that apply to the platform
│         └─ Environments             dev + prod (+ preview)
├─ (frontend or full-stack) Frontend  Next.js │ Vite React │ Vue │ Astro │ Angular
│    ├─ Language                      TypeScript │ JavaScript (Angular: TypeScript)
│    ├─ Design                        starter │ a landing-page template (every frontend)
│    └─ Deploy targets                Vercel │ Netlify │ Docker (not beside a serverless backend)
├─ Package manager (Node parts)       npm │ pnpm │ Yarn 1 │ Bun
├─ Plan: folder tree, modules, why each was added, commands that will run
└─ Confirm → compose → install → git → next steps
```

Production readiness is not a question. Pressing Enter through every question gives a full-stack Next.js and Express project with PostgreSQL, JWT, the recommended capabilities, Docker Compose, Docker and npm (`--quick` is leaner: no capabilities and no deploy target). Every question also has a flag (`--architecture`, `--stack`, `--platform`, `--auth`, `--capabilities`, `--infrastructure`, ...), so agents and CI create projects without a terminal; `praxiflow options` lists them all.

## What Praxis generates

| Shape | Backend | Layout |
| --- | --- | --- |
| `backend` | Express, Django, Gin, Convex or Supabase | the backend at the repository root |
| `fullstack` | Express, Django, Gin, Convex or Supabase, with any of the five frontends | `frontend/` and `backend/` for a server stack; `frontend/` beside `convex/` or `supabase/` for serverless |
| `frontend` | none | the frontend at the repository root |

Every generated project carries:

- with a frontend, the [SEO and AI-search basics](standard-frontend-architecture.md#seo-and-ai-search) of the site;
- `praxis.config.json` (schema version 4): the choices, the Praxis version that wrote it and the resolved modules;
- `praxis.fingerprints.json`: the SHA-256 of every file as Praxis wrote it, so `doctor` and `diff` tell your edits from template changes;
- `praxis.architecture.json` (every backend): layers, rules, contracts, anchors, features, capabilities, commands and generators;
- `AGENTS.md`, `ARCHITECTURE.md` and `CLAUDE.md`, and with a backend, folder notes and `docs/decisions/0001-architecture.md`, written from the record;
- with a backend, the enforcement config for the stack; and a CI that runs `praxiflow doctor` (on Express, Django and Gin, `praxiflow verify --fast` too).

## How a configuration becomes a project

```mermaid
flowchart LR
    A[Questionnaire answers, flags or praxis.config.json] --> V[Validate schema v4]
    V --> R[Resolve ordered modules and capability closure]
    T[Templates bundled in the npm package] --> C
    R --> C[Compose overlays, packages, env and patches in staging]
    C --> F[foundation.core: record, agent files, enforcement]
    F --> O[Rename staging to the destination]
    O --> D["Install unless --no-install"]
    D --> G["git init unless --no-git or inside a repository"]
```

Praxis does not download templates: the npm package ships the CLI and its module catalog, so generation works offline apart from the install. The module order is fixed (workspace, stack, database, auth, capabilities in canonical order, infrastructure, foundation, frontend, deployment), a package conflict or a missing patch anchor stops the run with nothing written, and the same Praxis version with the same configuration writes byte-identical output (`cli/scripts/runtime/determinism.mjs` checks it).

Before composing, Praxis checks that the tools it will run are installed (exit code 3 when one is missing). If the install or `git init` fails afterwards, the project is kept and the CLI prints the command that finishes it (exit code 5).

## After day one

Inside a generated project, `praxiflow` alone prints the status view: the architecture, drift, stale agent files, what can be added and the next command to run. The [agent foundation](agent-foundation.md) page describes the record, the generators (`add resource|endpoint|function|job|migration|...`), `verify`, the enforcement, `sync`, `explain`, `status` and the MCP tools; [CLI commands](cli-commands.md) lists every command and exit code.

## Product boundaries

Praxis writes the architecture, not the product. It cannot know what an application does, so it writes none of its business APIs, data model or rules: a new backend has health probes, sign-in routes when sign-in is chosen, and the structure features go into. `praxiflow add resource` writes a feature's files as a starting point; on Express, Django and Gin its routes are public until protected. Accounts and keys for outside services (Clerk, Sentry, cloud providers) are the user's.

Praxis is:

- a source generator and a catalog of maintained, tested modules;
- an architecture record, generators and checks that keep a project on its architecture;
- an MCP server and a Claude Code plugin for agents;
- a local gallery of landing-page templates, running live with their films.

Praxis is not:

- a hosted application builder, control plane or runtime framework;
- a dashboard or form generator (the templates are landing pages);
- a claim that every capability suits every project without review;
- a replacement for your own threat model, capacity planning, restore drills or security review.

What keeps a coding agent inside the architecture, and where that stops, is in [Guardrails for coding agents](guardrails.md). Praxis is source-available under [PolyForm Shield 1.0.0](licence.md); the projects it generates are yours.

## Authoritative sources

- CLI entry and command routing: [`cli/src/index.ts`](../cli/src/index.ts), [`cli/src/cli/run.ts`](../cli/src/cli/run.ts)
- Configuration model (schema version 4): [`cli/src/config/schema.ts`](../cli/src/config/schema.ts), normalisation of versions 1 to 3: [`cli/src/config/normalize.ts`](../cli/src/config/normalize.ts)
- Module resolution: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Composition: [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts)
- Architecture record and agent files: [`cli/src/foundation/`](../cli/src/foundation/)
- Generation and post-generation steps: [`cli/src/generator/generate.ts`](../cli/src/generator/generate.ts)
- Public website: [`web/`](../web/)
