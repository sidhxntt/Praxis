# Praxis

**The architecture foundation for agentic development.**

Coding agents are fast, but they pick a different architecture on every prompt and skip the operational work production needs. Praxis gives your project, and the people and agents working on it, one deliberate, documented, production-ready architecture, and keeps it enforced after day one. You choose the architecture once; agents build features inside it.

Praxis is one CLI, published on npm as [`praxiflow`](https://www.npmjs.com/package/praxiflow). It writes ordinary framework code that your team owns (Express, Django, Gin, Convex or Supabase, with a Next.js, Vite React, Vue, Astro or Angular frontend), with no runtime dependency on Praxis. It is free and source-available under the [PolyForm Shield License 1.0.0](LICENSE.txt): any use is allowed except providing a product that competes with Praxis. What it generates is yours, for anything, including commercial and client work. The landing-page templates, the fonts and two bundled skills have their own terms, in [NOTICE](NOTICE). Praxis writes the architecture, not your product; it installs no hooks and blocks no commands, and its checks catch mistakes. Versions up to and including 2.0.0 stay under the MIT licence.

## Start here

- [Technical documentation](docs/index.md): the source for the [Praxis GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki).
- [Backend layout contract](docs/layout-contract.md) and [Agent foundation](docs/agent-foundation.md): what every generated backend follows, and what keeps it on that path.
- [Migration from 1.x](docs/migration-from-1x.md): what changed in 2.0 and how to move a project.
- [Configuration-to-project summary](SUMMARY.md): intent, validation, resolution, ordering and staging, for beginners.
- [Template Agent Guide](docs/template-agent-guide.md): the bounded-context workflow for changing templates.
- [Release guide](RELEASING.md) and [changelog](cli/CHANGELOG.md).
- [Edge-case status](docs/edge-case-status.md): the 1.x edge-case findings and the pull requests that closed them.

## Ways to connect to Praxis

**Two main ways:**

1. **With your agent: the `praxis` connector** (new), hosted at `https://praxissflow.netlify.app/praxis/mcp` (streamable HTTP, read-only, no login). Add it to your agent and describe your idea. The agent writes a PRD first and waits for your approval, asks "Praxis recommended or manual?", asks the CLI's questions, then has you pick the landing page ([which previews you get](#landing-page-templates)), then shows the plan. After you confirm, it gives the exact `npx praxiflow ...` command and saves the PRD as `docs/PRD.md` in the project. Claude Code, Codex and Antigravity can run the command; a plain Claude Desktop chat does everything up to the plan and hands you the command and the PRD.

   ```bash
   claude mcp add --transport http praxis https://praxissflow.netlify.app/praxis/mcp   # Claude Code
   codex mcp add praxis --url https://praxissflow.netlify.app/praxis/mcp               # Codex
   ```

2. **By hand: `npx praxiflow`.** The builder asks the questions in your terminal ([Install and run](#install-and-run)).

**Other ways:**

- **`praxis-docs` connector** (`https://praxissflow.netlify.app/mcp`): the documentation only, read-only, no login.
- **`praxiflow` MCP server** (`npx -y praxiflow@latest mcp`): the CLI's commands as tools on your machine.
- **Claude Code plugin** ([`plugin/`](plugin/README.md)): the `praxiflow` skill and MCP server wiring.
- **`.mcp.json` in new projects:** every new project already registers `praxis-docs` and `praxiflow`.

The `praxis` connector starts projects; the `praxiflow` MCP server works on them. Setup for each agent: [Connect your agent](https://praxissflow.netlify.app/docs/get-started/connect-your-agent).

## Install and run

The CLI needs Node.js 20 or newer. The JavaScript projects it writes need Node.js 22.12 or newer (Astro 22.23.4, Angular 22.22.3), the minimum of their pinned frameworks and Vitest. Django projects need `pdm` and Gin projects `go` to install; serverless projects use the Convex or Supabase CLI pinned in the project. Praxis checks for every tool it will run before writing anything.

```bash
npx praxiflow
```

Or install it globally:

```bash
npm install --global praxiflow
praxiflow
```

The builder asks one question at a time, starting with what you are building and the architecture, shows the plan (the folder tree, each module and why it was added, the commands it will run, the pinned package manager) and asks before writing anything. Any answer can be changed from the plan without starting again. Pressing Enter through every question gives a sound default: full-stack Next.js and Express with PostgreSQL, JWT, the recommended capabilities, Docker Compose, Docker and npm.

For local development of Praxis itself:

```bash
npm ci
npm run build:cli
cd cli && npm link
```

### Landing-page templates

```bash
npx praxiflow templates          # the local gallery: every template and the starter page; waits for your pick
```

`--framework` limits the list, and `--out <dir>` writes a frontend-only project with your pick into an empty folder. An agent with a terminal (Claude Code, Codex, Antigravity) shows you this gallery, with the command or the `choose_template` and `template_choice` MCP tools; a chat without one (Claude Desktop) gives you the [website's preview links](https://praxissflow.netlify.app/preview). Praxis has no command that swaps the template of an existing project: your agent does it, as [Change the template of a project](https://praxissflow.netlify.app/docs/stacks/templates#change-the-template-of-a-project) describes.

### One feature for a project Praxis did not generate

```bash
npx praxiflow feature seo        # SEO and AI-search files for a Next.js, Vite, Vue, Astro or Angular site
npx praxiflow feature design     # the design skills, for your coding agent
npx praxiflow feature jwt-auth --stack express --out ../jwt-reference   # reference code to port, not a drop-in
```

It adds files, never overwrites one, and lists the edits left to you. See [praxiflow feature](docs/cli-commands.md#praxiflow-feature).

### Adopt an existing backend

```bash
npx praxiflow adopt --check      # can this repository be adopted, and what would change?
npx praxiflow adopt              # start; then praxiflow adopt --next after each stage
```

For Express (alone or with its frontend), Django, Gin, Supabase and Convex. Your agent moves the backend to the Praxis architecture in the same repository, and never changes your business logic. Praxis checks each stage with tests of what the backend did before, in a copy that never sees your `.env` or your database. See [praxiflow adopt](docs/cli-commands.md#praxiflow-adopt).

## Architecture first

| | Server | Serverless |
| --- | --- | --- |
| Backends | TypeScript + Express, Python + Django/DRF, Go + Gin (`--stack`) | Convex, Supabase (`--platform`) |
| Data | PostgreSQL, migrations in the repository | the platform's database (Convex tables; Supabase PostgreSQL with RLS) |
| Layout | the [backend layout contract](docs/layout-contract.md): composition root, config, platform, http, modules, jobs, db | the platform's folders, with the same conventions |
| Capabilities | all 29 on every stack | the ones that apply to the platform; the rest are refused with a reason |
| Infrastructure | Docker Compose always; Kubernetes and Terraform for AWS, Azure or GCP when chosen | the platform deploys |
| Frontend | Next.js, Vite React, Vue, Astro or Angular, landing-page templates on all five, deployed to Vercel, Netlify or Docker | the same, with the platform's client wired in, deployed to Vercel or Netlify |

Every backend gets the production baseline without asking: typed configuration with production guards, JSON logs with request IDs, one error envelope, `/api/v1/health/{live,ready,startup}`, security headers, a CORS allow-list, body and rate limits, a PostgreSQL-backed `Idempotency-Key`, advisory locks, graceful shutdown, migrations as their own step, a non-root image that installs only from the lockfile, and a CI with SHA-pinned actions, Gitleaks, the stack's lint, type check and tests, a dependency audit, SAST, Trivy, Checkov, an SBOM, the architecture check, `praxiflow doctor` and `praxiflow verify --fast`. See [Server backends](docs/server-backends.md), [Serverless architecture](docs/serverless-architecture.md) and the [capability matrix](docs/capability-architecture.md).

Every frontend pairs with every backend in a full-stack project: a server stack sits in `backend/` beside `frontend/`, with the frontend's typed client committed, Compose running both and an end-to-end script; a serverless platform's folder sits beside `frontend/`. Not available yet in this build: Clerk and Supabase Auth on Django and Gin (they have JWT or no auth), and a Docker image of the frontend beside a serverless backend. `praxiflow options` lists these, and the combinations a compatibility rule refuses, each with the reason.

### SEO and AI search in every site

Every generated site, on all five frameworks, with the starter page or a landing-page template, alone or beside a backend, ships the technical basics of SEO and AI search (AEO), made from the project's name and a description:

- a page title and meta description, a canonical URL, and Open Graph and Twitter card tags;
- `robots.txt`, `sitemap.xml` and `llms.txt`;
- schema.org JSON-LD for the site;
- on Vite, Vue and Angular, which render in the browser, the tags, the JSON-LD and a short `<noscript>` summary in the served HTML, so crawlers that run no JavaScript still see them.

The public site address is one setting in the frontend's `.env`, with a localhost default: set it before you publish. Private and utility pages, such as status pages, are left out of the sitemap. No ranking or citation is promised: the content is yours.

## The agent foundation

Every generated backend carries:

- **`praxis.architecture.json`**, the machine-readable record of its layers, rules, contracts, anchors, features, capabilities, commands and generators;
- **agent files written from it**: `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes and `docs/decisions/0001-architecture.md`;
- **enforcement generated from it**: dependency-cruiser (Express), import-linter (Django), go-arch-lint (Gin), ESLint rules (Convex), SQL and RLS checks (Supabase), plus `praxiflow doctor --architecture`;
- **feature generators**: `praxiflow add resource orders --fields "title:string,total:int"` writes the module, model, migration, OpenAPI entries, router registration and tests the Praxis way;
- **one check for agents**: `praxiflow verify` runs the static checks, the tests and the runtime probes, and reports every finding with its file, line, rule and fix;
- **MCP tools** for every command that reads or changes a project (`praxiflow mcp`), and a Claude Code plugin in [`plugin/`](plugin/README.md). See [Use Praxis with your agent](docs/using-with-agents.md).

```bash
praxiflow                                        # status: architecture, drift, stale agent files, the next command
praxiflow add resource orders --fields "title:string,total:int,customerId:ref(customers)"
praxiflow verify --fast --json                   # static checks and tests, one JSON document
praxiflow explain src/modules/orders/service.ts  # layer, rules, imports and the generator for a path
praxiflow sync                                   # rewrite the agent files and enforcement from the record
praxiflow add sentry                             # add a capability with the wiring create would write
praxiflow doctor                                 # drift from praxis.config.json and known defects; non-zero for CI
praxiflow diff                                   # what changed since generation
praxiflow upgrade --dry-run                      # what a newer Praxis would change; a 1.x layout lists what moves where
praxiflow client openapi/openapi.yaml --out ../frontend/lib/api-client   # a typed TypeScript client
praxiflow view                                   # read-only dashboard in the browser
praxiflow templates                              # the landing-page templates in a local gallery
```

Run `praxiflow view` inside a project for a read-only dashboard on `127.0.0.1`: the command to run next, each feature with its routes, tests, findings and last commit, the architecture map, the API, the environment variable names each module needs (never their values), health, verify runs, trends, changed files, commits, and your other Praxis projects. See [praxiflow view](docs/cli-commands.md#praxiflow-view).

### Design and agent kit

Every project with a frontend, alone or beside any backend, also gets a design and agent-workflow kit as ordinary files (the `foundation.design` module; a backend alone gets none of it):

- **Skills Claude Code loads** from `.claude/skills/` at the repository root: `web-design` (how to do UI work in the project, with references and a script that looks at a page at three widths), `brand` (name, words, logo, colour, type), `threejs` and `web-motion` (both MIT).
- **Guides for working with coding agents** in `docs/agents/`: writing tasks, context, Claude Code, skills, parallel work, security and payments.
- **A design decisions section** in the frontend's `DESIGN.md`, and pointers to all of it in `AGENTS.md` and `CLAUDE.md`.

[Design and agent kit](docs/design-kit.md) has the details.

[Agent foundation](docs/agent-foundation.md) describes each piece; [CLI commands](docs/cli-commands.md) lists every command and the exit codes (0 success, 1 problems found, 2 usage, 3 a missing tool, 4 a composition conflict, 5 a failed install or `git init` with the project kept, 130 interrupted).

## Without prompts, and from an AI agent

Every question has a flag (`praxiflow options` lists them), so a project can be created with no terminal:

```bash
praxiflow shop --type fullstack --stack express --framework vite --capabilities background-jobs,sentry --pm pnpm --json
praxiflow api --type backend --stack gin --auth jwt --capabilities recommended --infrastructure kubernetes
praxiflow notes --type fullstack --architecture serverless --platform convex --framework next --auth clerk
praxiflow propose "a booking site for my yoga studio where clients log in"
```

`--json` prints one machine-readable result or error, and `--dry-run` prints the plan without writing anything. `praxiflow mcp` runs the MCP server: `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` for new projects, `choose_template` and `template_choice` for the template gallery, and `status`, `verify`, `doctor`, `doctor_fix`, `diff`, `upgrade`, `sync`, `explain`, `add_module` and the generator tools for a project Praxis generated.

## Configuration files

Every project records its choices in `praxis.config.json` (schema version 4):

```json
{
  "$schema": "https://unpkg.com/praxiflow@2.8.0/schema/praxis.config.schema.json",
  "schemaVersion": 4,
  "praxisVersion": "2.8.0",
  "name": "shop",
  "shape": "fullstack",
  "backend": {
    "architecture": "server",
    "stack": "express",
    "database": "postgres",
    "auth": { "provider": "jwt", "social": false, "fineGrained": false },
    "capabilities": {
      "requested": ["background-jobs", "sentry"],
      "resolved": ["jwt-auth", "redis-cache", "background-jobs", "sentry"]
    },
    "infrastructure": { "kubernetes": false, "terraform": null },
    "deployment": ["docker"]
  },
  "frontend": {
    "framework": "next",
    "language": "typescript",
    "styling": "tailwind-shadcn",
    "ui": { "mode": "starter" },
    "deployment": ["docker"]
  },
  "packageManager": "npm",
  "packageManagerVersion": "11.17.0",
  "modules": ["workspace.fullstack", "server.express", "database.postgres", "auth.jwt", "capability.redis-cache", "capability.background-jobs", "capability.sentry", "infra.compose", "foundation.core", "frontend.next", "styling.tailwind-shadcn", "deployment.docker"],
  "fingerprints": "sha256:…"
}
```

A serverless backend replaces `stack`, `database`, `infrastructure` and `deployment` with `"platform": "convex" | "supabase"` and `"environments": ["dev", "prod"]`. `praxisVersion`, `modules` and `fingerprints` are provenance: modules are always resolved again, and `resolved` capabilities are recomputed, never trusted. Configurations from Praxis 1.x (schema versions 1 to 3) are still read and normalised ([Migration from 1.x](docs/migration-from-1x.md)).

```bash
praxiflow --config praxis.config.json --out ../shop-again   # the same project, byte for byte, with the same version
```

A file can extend team presets, so the team sets the stack once and each service sets only its name: `{ "extends": "../team.praxis.json", "name": "orders" }`.

## How generation works

```text
CLI answers, flags or praxis.config.json
→ schema version 4 validation (1.x records normalised first)
→ ordered modules: workspace → stack → database → auth → capabilities → infrastructure → foundation → frontend → deployment
→ manifest-driven composition in a staging folder
→ foundation.core: the architecture record, agent files and enforcement config
→ atomic rename into place → install → git init
```

Modules contribute overlays (framework-native files), package and environment contributions, and patches at declared `@praxis:` anchors. A package conflict, a missing or ambiguous anchor or any other composition error leaves no partial project behind (exit code 4). Installation and `git init` run afterwards (skip them with `--no-install` and `--no-git`); if one fails, the project is kept and the CLI prints the command that finishes it. The same version and configuration always write the same bytes.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `cli/` | The published `praxiflow` package: CLI, templates, foundation library, generators, `verify`, MCP server, tests and the runtime harness |
| `web/` | The public website; its questionnaire reads `web/lib/cli-options.json`, the output of `praxiflow options --json` |
| `docs/` | Canonical Markdown source for the GitHub Wiki, and the design specs |
| `eval/` | The agent evaluation: tasks, arms, runner, a grader with no Praxis code, and the report ([Agent evaluation](docs/agent-evaluation.md)) |
| `plugin/` | Claude Code plugin: the `praxiflow` skill and MCP server wiring |
| `scripts/` | Documentation validation, context resolution, Wiki rendering, the website options export and the owner-run look-alike name registration |

## Checks

```bash
npm ci
npm run build:cli
npm --workspace cli test
npm run docs:check
npm run web:options:check   # the website questionnaire matches the CLI
npm run build:web
node cli/scripts/runtime/verify.mjs --list   # runtime harness targets; needs Docker
node cli/scripts/runtime/determinism.mjs     # same config twice, identical bytes
```

For detailed architecture, runtime ownership, extension points and verification boundaries, continue in the [technical documentation](docs/index.md).
