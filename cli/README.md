# Praxis

**The architecture foundation for agentic development.**

Praxis (`praxiflow` on npm) generates production-ready projects and keeps their architecture enforced. You choose the architecture once, server (TypeScript + Express, Python + Django/DRF, Go + Gin, each with PostgreSQL) or serverless (Convex, Supabase), with a Next.js, Vite React, Vue, Astro or Angular frontend if you want one. Every backend gets the full production baseline and a machine-readable architecture record that drives its agent files, feature generators, `verify` and the enforcement in its CI. Coding agents then build features inside that architecture instead of inventing a new one on every prompt.

The output is ordinary framework code that your team owns, with no runtime dependency on Praxis. Praxis is free and source-available under the PolyForm Shield License 1.0.0 (`LICENSE.txt`): any use is allowed except providing a product that competes with Praxis. What it generates is yours, for anything, including commercial and client work. The landing-page templates may be used and changed in your own or a client's website, but not sold or shared as templates or kits, or added to another template library or generator (`NOTICE`). Praxis writes the architecture, not your product; it installs no hooks and blocks no commands, and its checks catch mistakes. Versions up to and including 2.0.0 stay under the MIT licence.

## Ways to connect to Praxis

**Two main ways:**

1. **With your agent:** add the `praxis` connector (new), `https://praxissflow.netlify.app/praxis/mcp` (streamable HTTP, read-only, no login), and describe your idea. It takes you through a PRD and your approval, the CLI's questions and the plan, then gives the `npx praxiflow ...` command and has the PRD saved as `docs/PRD.md`. A plain Claude Desktop chat cannot run the command, so it hands you the command and the PRD.
2. **By hand:** `npx praxiflow` ([Install](#install)).

**Other ways:** the `praxis-docs` connector (documentation only), the `praxiflow` MCP server, the Claude Code plugin, and the `.mcp.json` in new projects ([Your coding agent](#your-coding-agent)).

The `praxis` connector starts projects; the `praxiflow` MCP server works on them.

## Install

The CLI needs Node.js 20 or newer. The JavaScript projects it writes need Node.js 22.12 or newer (Astro 22.23.4, Angular 22.22.3) because of their pinned frameworks and Vitest; Django projects need `pdm` and Gin projects `go`. Praxis is public on npm and needs no registry configuration:

```bash
npx praxiflow
# or
npm install --global praxiflow && praxiflow
```

## Usage

```bash
praxiflow                                   # interactive builder (needs a terminal)
praxiflow my-app --quick                    # recommended defaults
praxiflow --config praxis.config.json --out ../my-app-2   # regenerate a saved configuration into a new folder
praxiflow api --type backend --stack django --capabilities recommended
praxiflow notes --type fullstack --architecture serverless --platform supabase --framework next
praxiflow site --type frontend --framework astro --dry-run --json
praxiflow options                           # every question, value and rule (--json for machines)
praxiflow propose "a booking site for my yoga studio"     # a proposed configuration, explained
praxiflow schema                            # JSON Schema of praxis.config.json
praxiflow mcp                               # MCP server for AI agents
praxiflow completion zsh                    # shell completion (bash, zsh, fish)
```

### What a run looks like

The builder asks one question at a time, architecture first: server (language and framework; PostgreSQL is fixed; authentication and its options; capabilities in groups with the recommended set ticked; infrastructure; deploy targets) or serverless (platform, authentication, the capabilities that apply, environments); then the frontend and the package manager. Every option has a one-line hint and the recommended one is marked, so Enter alone gives a sound project. Options this build cannot create yet are shown crossed out with the reason. After the last question it shows the plan and asks before writing anything:

```text
◇  Plan
│  Folder           my-shop/
│  Package manager  npm 11.17.0 (pinned in package.json)
│
│  Project tree
│    my-shop/                  112 files
│    ├── backend/              69 files
│    │   ├── src/              35 files
│    …
│  Modules
│    server.express           Express + TypeScript API, production baseline
│    capability.redis-cache   Redis caching
│    …
│  Commands that will run
│    npm install
│    git init
│
◆  Create this project?
│  ● Yes, create it
│  ○ Change: Project name  my-shop
│  ○ Change: Language and framework  TypeScript + Express
│  …
│  ○ No, stop here  nothing is written
```

"Change: …" goes back to any question without starting again. `--dry-run` prints the same plan. Each step then reports its time, and the run ends with next steps printed outside the frame, so they paste straight into a shell (for a server backend: copy `.env.example`, start PostgreSQL and the selected services with `docker compose up -d --wait`, set the secrets, run `migrate`, then `dev`). If an install fails, the project is kept and the command that finishes the setup is printed. A mistyped command, flag or value names the one you probably meant.

### Without prompts (CI, scripts and AI agents)

Every builder question has a flag; a run with any of them asks nothing, and the questions it leaves out take the defaults.

| Flag | Values |
| --- | --- |
| `--type` | `fullstack`, `backend`, `frontend` |
| `--architecture` | `server`, `serverless` |
| `--stack` | `express`, `django`, `gin` |
| `--platform` | `convex`, `supabase` |
| `--auth` | `none`, `jwt`, `clerk`, `supabase` (server); `platform`, `clerk` (serverless) |
| `--auth-options` | `social`, `fine-grained` |
| `--capabilities` | comma-separated capabilities, `recommended` or `none` |
| `--infrastructure` | `compose`, `kubernetes`, `terraform` |
| `--cloud` | `aws`, `azure`, `gcp` (with Terraform) |
| `--environments` | `dev`, `prod`, `preview` (serverless) |
| `--language` | `typescript`, `javascript` (the frontend's) |
| `--framework` | `next`, `vite`, `vue`, `astro`, `angular` |
| `--ui` | `starter` or a landing-page template id (every frontend: Next.js, Vite, Vue, Astro, Angular) |
| `--deploy` | comma-separated `vercel`, `netlify`, `railway`, `render`, `docker`, or `none` |
| `--package-manager`, `--pm` | `npm`, `pnpm`, `yarn` (Yarn 1), `bun` |

The 1.x flags (`--type pro`, `--stack python-django|go-gin`, `--auth self-hosted`, `--backend`, `--cache`) still work, each with a one-line deprecation notice. `--json` prints one JSON document (a failure is `{"ok": false, "error": {"code", "message"}}`), and `--dry-run` writes nothing. Exit codes: 0 success, 1 problems found, 2 usage error, 3 a missing tool, 4 a composition conflict (nothing written), 5 a failed install or `git init` (the project is kept), 130 interrupted.

### Team presets

A configuration file may extend others, so a team file sets the stack once and each service sets only its name:

```json
{ "extends": "../team.praxis.json", "name": "orders" }
```

### SEO and AI search in every site

Every project with a frontend ships the basics of SEO and AI search (AEO), made from the project's name and a description: page title and meta description, canonical URL, Open Graph and Twitter card tags, `robots.txt`, `sitemap.xml`, `llms.txt` and schema.org JSON-LD. On Vite, Vue and Angular they are in the served HTML with a short `<noscript>` summary, for crawlers that run no JavaScript. The public site address is one setting in the frontend's `.env` (localhost by default). No ranking or citation is promised: the content is yours.

## Your coding agent

Every new project has a `.mcp.json` with two MCP servers: `praxis-docs`, the Praxis documentation (read-only, no login), and `praxiflow`, this CLI pinned to the version that generated the project. The same two are in `.cursor/mcp.json` (Cursor), `.agents/mcp_config.json` (Antigravity) and `.codex/config.toml` (Codex, which reads it once you trust the project). Its `view` and `client` tools open the dashboard and write a typed API client. To add the servers by hand, run inside the project folder:

```bash
claude mcp add --transport http praxis-docs https://praxissflow.netlify.app/mcp
claude mcp add praxiflow -- npx -y praxiflow@latest mcp
```

The screen after creation also prints a first prompt that has the agent learn the project, brief you, set it up, check it with `praxiflow doctor` and `praxiflow verify --fast`, and propose what to do next.

## Inside a generated project

```bash
praxiflow                       # status: architecture, drift, stale agent files, the next command
praxiflow add resource orders --fields "title:string,total:int"   # a feature module the Praxis way
praxiflow add endpoint orders POST /orders/:id/cancel              # one route in a module
praxiflow add job orders send-receipts --schedule "0 3 * * *"      # a background or scheduled job
praxiflow add migration add_order_status                           # an empty migration
praxiflow verify --fast --json  # static checks and tests; without --fast also the runtime probes
praxiflow explain src/modules/orders/service.ts   # layer, rules, imports, generator
praxiflow sync                  # rewrite the agent files and enforcement from praxis.architecture.json
praxiflow view                  # read-only dashboard in the browser: architecture map, health, API and env names
praxiflow templates             # the landing-page templates in a local gallery (works outside a project too)
praxiflow add sentry            # add a capability with the wiring create would write
praxiflow doctor [--fix] [--architecture]          # drift, known defects, architecture rules
praxiflow diff                  # what changed relative to a fresh foundation
praxiflow upgrade --dry-run     # what this version would change; then upgrade applies the fingerprint-exact part
praxiflow client openapi/openapi.yaml --out ../frontend/lib/api-client   # a typed client
```

Convex projects also have `add function` and `add internal`; Supabase projects `add function` and `add rpc`. Every generated backend carries `praxis.architecture.json`, `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes, a decision record and the stack's enforcement config (dependency-cruiser, import-linter, go-arch-lint, ESLint rules, SQL checks), and its CI runs `praxiflow doctor` and `praxiflow verify --fast` with the exact Praxis version that wrote it. `praxis.fingerprints.json` records what Praxis wrote, so `doctor`, `diff` and `sync` tell your edits from template changes.

Every project with a frontend also gets a design and agent kit: skills in `.claude/skills/` (`web-design`, `brand`, `threejs`, `web-motion`), guides for working with coding agents in `docs/agents/`, and a design decisions section in `DESIGN.md`. See [Design and agent kit](https://github.com/sidhxntt/Praxis/blob/main/docs/design-kit.md).

At a terminal the builder opens with the Praxis banner, shows a step rail above each question and ends with a card of next commands; piped output, CI, `NO_COLOR`, `--json` and the MCP server get plain text.

## Landing-page templates

```bash
npx praxiflow templates                                    # pick a template or the starter page in a local gallery
npx praxiflow templates --framework next --out ../new-look # and write a frontend-only project with it
```

An agent with a terminal (Claude Code, Codex, Antigravity) uses this gallery, with the command or the `choose_template` and `template_choice` MCP tools; a chat without one (Claude Desktop) uses the [website's preview links](https://praxissflow.netlify.app/preview). To change the template of an existing project, your agent copies the new page from such a folder: [Change the template of a project](https://praxissflow.netlify.app/docs/stacks/templates#change-the-template-of-a-project).

## One feature for a project Praxis did not generate

Unreleased: in the next version after 2.5.1.

```bash
npx praxiflow feature seo        # page tags, JSON-LD, robots.txt, sitemap.xml and llms.txt for a frontend
npx praxiflow feature design     # the web design, brand, motion and three.js skills for your agent
npx praxiflow feature jwt-auth --stack express --out ../jwt-reference   # reference code and a porting guide
```

`seo` and `design` add files, never overwrite one, and list the edits left to you. The backend features are reference code for your agent to port, not a drop-in. `praxiflow feature --help` lists them.

## Adopt an existing Express backend

Unreleased: in a version after 2.5.1. `npx praxiflow adopt --check` says whether the repository can move to the Praxis architecture in place (Express 5, TypeScript, Prisma 7, PostgreSQL); `npx praxiflow adopt` starts, and `--next` checks each stage your agent finishes.

## MCP server and Claude Code plugin

Setup for Claude Code, other MCP clients and the plain CLI: [Use Praxis with your agent](https://github.com/sidhxntt/Praxis/wiki/Using-With-Agents).

`praxiflow mcp` starts an MCP server on stdio: `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` for new projects; `choose_template` and `template_choice` for the template gallery; `feature` and `adopt` for a project Praxis did not generate; `status`, `verify`, `doctor`, `doctor_fix`, `diff`, `upgrade`, `sync`, `explain`, `add_module` and the generators (`add_resource`, `add_endpoint`, `add_function`, `add_internal`, `add_rpc`, `add_job`, `add_migration`) for a project Praxis generated. The [Claude Code plugin](https://github.com/sidhxntt/Praxis/tree/main/plugin) wires it up with a skill:

```text
/plugin marketplace add sidhxntt/Praxis
/plugin install praxiflow@praxis
```

## Upgrading from 1.x

Configurations from Praxis 1.x (schema versions 1 to 3) are read and normalised; the generated layout of every server backend changed, so 1.x projects are not restructured in place. `doctor`, `diff` and `add` keep working on them. To move one to 2.0, run `praxiflow upgrade` in it, which lists each of your files with where it goes in the 2.0 layout, then `praxiflow upgrade --out ../my-app-2`, which writes a 2.0 project from the same configuration into a new folder and changes nothing in the old one, and move your code across. See [Migration from 1.x](https://github.com/sidhxntt/Praxis/blob/main/docs/migration-from-1x.md).

Full documentation is in the [Praxis repository](https://github.com/sidhxntt/Praxis) and [GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki). Changes per release are in [`CHANGELOG.md`](https://github.com/sidhxntt/Praxis/blob/main/cli/CHANGELOG.md), which also ships in the package.
