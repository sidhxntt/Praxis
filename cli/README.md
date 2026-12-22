# Praxis Flow

Praxis Flow is a composable CLI for generating native frontend, backend, full-stack, and production-backend projects. It includes five frontend frameworks, JavaScript and TypeScript support, 18 animated landing-page heroes for Next.js and Vite (React), Express projects, and Praxis Pro backends for Django/DRF or Go/Gin with any of 29 capabilities.

Praxis is free and MIT-licensed, Praxis Pro included: "Pro" means production, not a paid tier, and there is no licence key or account. The hero pictures carry a `NOTICE`: their licence is not yet confirmed.

## Install from npm

The CLI needs Node.js 20 or newer. The JavaScript projects it writes need Node.js 22.12 or newer (Astro 22.23.4, Angular 22.22.3) because of their pinned frameworks and Vitest; Pro projects need `pdm` (Django) or `go` (Gin).

Praxis Flow is public on npm and requires no registry configuration or authentication:

```bash
npm install --global praxiflow
praxiflow
```

Or run it without a permanent global installation:

```bash
npx praxiflow
```

## Usage

```bash
praxiflow                                   # interactive builder (needs a terminal)
praxiflow my-app --quick                    # recommended defaults
praxiflow --config praxis.config.json       # from a saved configuration
praxiflow --config praxis.config.json --out ../my-app-2   # regenerate into a new folder
praxiflow site --type frontend --framework astro          # no prompts; flags answer the questions
praxiflow site --type frontend --dry-run --json           # what would be written, as JSON
praxiflow options                           # every question, value and rule
praxiflow propose "a booking site for my yoga studio"     # proposed configuration, explained
praxiflow schema                            # JSON Schema of praxis.config.json
praxiflow mcp                               # MCP server for AI agents
praxiflow --version
praxiflow help
```

Options: `--quick`, `--config <file>` (or `--config=<file>`), `--out <dir>`, `--no-install`, `--no-git`, `--dry-run`, `--json`, `-v/--version`, `-h/--help`. `praxiflow --help` groups the commands and starts with examples; each day-two command has its own `--help`.

### What a run looks like

The interactive builder asks one question at a time, architecture first: server (TypeScript + Express, Python + Django or Go + Gin; PostgreSQL is fixed; authentication and its options; capabilities in groups with the recommended set ticked; infrastructure; deploy targets) or serverless (platform, authentication, the capabilities that apply, environments); then the frontend and the package manager. Every option has a one-line hint and the recommended one is marked, so Enter alone gives a sound project: full-stack, Express, PostgreSQL, JWT, Redis caching, Docker Compose, Docker, npm. Options this build cannot create yet are shown crossed out with the reason. After the last question it shows the plan, with the folder tree, each module and why it is there, the commands it will run and the pinned package manager, and asks before writing anything:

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
│  ● Yes, create it (recommended)
│  ○ Change: Project name  my-shop
│  ○ Change: Language and framework  TypeScript + Express
│  …
│  ○ No, stop here  nothing is written
```

"Change: …" goes back to any question without starting again: later answers that are still valid are kept, and an answer the change rules out is asked again with a note saying why. `--dry-run` prints the same plan.

Each step then reports its time, and the install shows the time spent and the latest line from the package manager while it runs:

```text
◇  Generated 53 files in my-shop  0.5s
│
◐  Installing dependencies (npm install)  52s  found 0 vulnerabilities
```

```text
◇  Installed dependencies (npm install)  52.9s
│
◇  Initialized a Git repository (git init)  0.1s
│
└  my-shop is ready (53.6s). Happy building ✨

Next steps
  cd my-shop
  cp frontend/.env.example frontend/.env
  cp backend/.env.example backend/.env
  # set JWT_SECRET in backend/.env (32+ random characters)
  # PostgreSQL at DATABASE_URL; a local one with Docker:
  docker run -d --name my-shop-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app -p 5432:5432 postgres:17
  cd backend && npm run db:migrate && cd ..
  npm run dev
```

The next steps sit below the frame, so they copy into a shell as they are: the `cp .env.example` and migration commands, a `docker run` line for each local service the backend needs (PostgreSQL, MongoDB, Redis, Memcached), and `npm run dev`. "Learn more" follows (the project's README and AGENTS.md, `praxiflow add`, `praxiflow doctor`, the docs). After the builder, the same project is also printed as one `npx praxiflow ... --type ... --pm ...` command for scripts and CI. If an install fails, the last lines of the tool's output and the command that finishes the setup are shown (`cd my-shop && npm install && git init`); Ctrl-C during an install keeps the project and prints the same command. A mistyped command (`praxiflow doctr`) or flag (`--framwork`) names the one you probably meant, and so does a shortened value (`--type front`).

`--quick` shows a short summary of the choices without asking. `--config`, answer flags and runs without a terminal print the same steps, plan and next steps as plain lines without colour, spinner or frame; `NO_COLOR` turns colour off at a terminal too.

### Without prompts (CI, scripts and AI agents)

Every builder question has a flag, so any project can be created without a terminal or a config file. A run with any of these flags asks nothing; questions it leaves out take the builder's defaults.

```bash
praxiflow shop --type fullstack --framework vite --database mongo --cache redis --deploy docker --pm pnpm
praxiflow site --type frontend --framework next --ui quanta
praxiflow orders --type pro --stack go-gin --capabilities recommended,kubernetes
praxiflow infra --type pro --capabilities terraform --cloud gcp
```

| Flag | Values |
| --- | --- |
| `--type` | `fullstack`, `frontend`, `backend`, `pro` |
| `--language` | `typescript`, `javascript` |
| `--framework` | `next`, `vite`, `vue`, `astro`, `angular` |
| `--styling` | `tailwind-shadcn` |
| `--ui` | `starter` or a hero id (next and vite) |
| `--backend` | `express` |
| `--database` | `postgres`, `mongo`, `none` |
| `--auth` | `self-hosted`, `clerk`, `supabase`, `none` |
| `--cache` | `redis`, `memcached`, `none` |
| `--deploy` | comma-separated `vercel`, `netlify`, `railway`, `render`, `docker`, or `none` |
| `--package-manager`, `--pm` | `npm`, `pnpm`, `yarn` (Yarn 1; generation stops on Yarn 2 and later), `bun` |
| `--stack` | `python-django`, `go-gin` |
| `--capabilities` | comma-separated Pro capabilities, `recommended` or `none` |
| `--cloud` | `aws`, `azure`, `gcp` (with Terraform) |

`praxiflow options` lists every value with a plain description, the defaults and the combination rules (`--json` for machine-readable output). Flags also override `--quick` defaults and the values in a `--config` file. An unsupported value is rejected with the valid values, for example `--database value is unsupported: "sqlite". Valid values: postgres, mongo, none`.

- `--json` prints one JSON document on stdout: the destination, the configuration record, the resolved modules, every file written, the commands run and the next steps. A failure prints `{"ok": false, "error": {"code", "message", ...}}` with the valid values for an unsupported value. Install and Git output go to stderr. With `--json` Praxis never prompts.
- `--dry-run` resolves everything and lists the files a real run would write, without writing anything.
- `praxiflow schema` prints the JSON Schema of `praxis.config.json`. The schema ships in the package at `schema/praxis.config.schema.json`, and every generated `praxis.config.json` points to it in `$schema`.
- `praxiflow propose "<description>"` turns a plain description into a configuration and explains each choice in one line. It uses fixed keyword rules and no network.
  - **Project type.** Frontend words ("frontend", "static site", "landing page", "website", "blog") give a frontend. A frontend framework on Vercel or Netlify gives one too. API words ("API", "backend", "server", "REST", "Express") give a backend. Both kinds of word give a full-stack project, and so does a frontend with a database, sign-in or a cache, because those need a server. Django, Go, Kubernetes, Terraform and "production-ready" give a Pro backend unless the description also wants a frontend. When nothing settles it, the proposal is full-stack and its reason says that nothing narrowed it down.
  - **Name.** The name comes from the description only when it gives one: `called Moonlight`, `named Moonlight`, a quoted `"Moonlight"`, `moonlight app`, or what it is for (`for my yoga studio`). Otherwise the name is `my-app`; pass `--name` to choose one. Words such as "deployed", "pnpm", "frontend" or a framework or host name are never used as a name.

### Team presets

A configuration file may extend others, so a team file sets the stack once and each service sets only its name:

```json
{ "extends": "../team.praxis.json", "name": "orders" }
```

Files named in `extends` (a path or a list, relative to the file) are read first; objects merge key by key and other values are replaced. A preset may leave out `schemaVersion` and Pro's `resolvedCapabilities`. `praxiflow orders --config team.praxis.json` also works with a preset that has no name.

### Deployment targets

`--deploy` takes any combination of `vercel` and `netlify` (they host the frontend, so the project needs one), `railway` and `render` (they host the backend) and `docker`. Praxis writes `vercel.json`, `netlify.toml`, `.railway/railway.ts`, `render.yaml`, or a Dockerfile per app with a Compose file for the database and cache. Each installs from the committed lockfile with the chosen package manager; in a full-stack project Railway, Render and the Docker images build from the workspace root, where the lockfile lives. The install root's `package.json` pins the exact package manager release in `packageManager`, and an install with another major stops (npm with `engine-strict`, pnpm and Yarn 1 through `engines`, Bun through a `preinstall` check). Nothing is deployed for you. On Render, `preDeployCommand` (the database migration) runs only on paid instance types; the comment in `render.yaml` says what to run on the free type.

### MCP server and Claude Code plugin

`praxiflow mcp` starts an MCP server on stdio with the tools `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` for new projects, and `status`, `add_module`, `doctor`, `doctor_fix`, `diff`, `explain` and `sync` for a project Praxis generated (they take its folder as `project`). The [Claude Code plugin](https://github.com/sidhxntt/Praxis/tree/main/plugin) wires it up together with a skill that walks an agent through proposing, confirming, previewing and creating a project:

```text
/plugin marketplace add sidhxntt/Praxis
/plugin install praxiflow@praxis
```

The MCP server and plugin need praxiflow 1.4.5 or later.

### Praxis Pro capabilities

`--type pro` builds a Django/DRF or Go/Gin API with Docker Compose, CI and Dependabot. Pick capabilities with `--capabilities` (`recommended`, `none`, or a list); some add others, and `pro.resolvedCapabilities` in `praxis.config.json` records the result. Autoscaling, high availability and cloud secrets add Kubernetes; edge protection, database resilience and multi-region disaster recovery add Terraform, which needs `--cloud aws|azure|gcp` and also adds Kubernetes. `praxiflow options` prints every capability and what it adds.

Pro images install only what `pdm.lock` or `go.sum` pins. The generated workflow runs Gitleaks, the stack's linters and scanners (ruff, mypy, bandit and pip-audit; or gofmt, `go vet`, golangci-lint, govulncheck and gosec), the tests, Trivy on the image, Checkov with the project's `.checkov.yaml`, a Syft SBOM and `praxiflow doctor`, and it passed on its first push to GitHub on both stacks, with every capability and with none.

### After day one

Inside a generated project:

```bash
praxiflow                       # status: architecture, drift, stale agent files, the next command
praxiflow verify --fast         # static checks and tests; --json for agents
praxiflow sync                  # regenerate the agent files from praxis.architecture.json
praxiflow explain src/modules/users/service.ts   # layer, rules, imports, generator
praxiflow add                   # list the modules this project can still add
praxiflow add cache.redis       # add one module with the wiring create would write (add only adds)
praxiflow doctor                # check the project against praxis.config.json; non-zero exit for CI
praxiflow doctor --fix          # known fixes, files newer templates write; record fingerprints
praxiflow diff                  # show what changed relative to a fresh foundation
praxiflow client openapi.yaml --out src/api   # typed TypeScript client, no network
```

`praxis.fingerprints.json` records the SHA-256 of every file as Praxis wrote it, so `doctor` and `diff` tell your edits from template changes with any Praxis version; `doctor --fix` applies the known fixes of older releases to unedited files, creates files newer templates write that the project never had (never over an existing file), and records fingerprints for a project without them. Every generated CI workflow ends with `praxiflow doctor`, run with the version recorded in `praxis.config.json`; until that version is on npm the step prints a notice and passes. An Express backend and a Pro API ship `openapi/openapi.yaml`, so a Flow frontend can call either through `npx praxiflow client <api>/openapi/openapi.yaml --out frontend/src/api` (in a full-stack workspace, `npx praxiflow client backend/openapi/openapi.yaml --out frontend/src/api`, or `frontend/lib/api-client` for Next.js).

Before composing, Praxis checks that the tools it will run (`git`, the package manager, `pdm` or `go`) are installed. If an install step fails afterwards, the project is kept and the error prints the commands to finish. Inside an existing Git repository, `git init` is skipped.

`praxis.config.json` records the project, not the run: it carries a `$schema` reference, `schemaVersion` 3, the `praxisVersion` that wrote it and the resolved `modules`, and leaves out `--no-install` and `--no-git`.

Every generated project includes `AGENTS.md` (commands for the chosen package manager, the rules its CI enforces, the `@praxis:` anchors, the extension rules for its stack, and the version-pinned `npx praxiflow@<version>` commands with the modules it can still add), `ARCHITECTURE.md`, and a one-line `CLAUDE.md` that points Claude Code at `AGENTS.md`. The README links them and shows how to regenerate with the same Praxis version.

Generated backend projects include `.env.example`; copy it to `.env` and configure every required value before starting the backend. Every generated project includes a README, a `.gitignore` that keeps `.env`, dependencies and build output out of Git, and a `.gitattributes` that keeps line endings LF; every generated frontend includes a `DESIGN.md` and a `theme.css` of design tokens, the selected hero's or the starter's.

Full documentation is available in the [Praxis repository](https://github.com/sidhxntt/Praxis) and [GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki). Changes per release are in [`CHANGELOG.md`](https://github.com/sidhxntt/Praxis/blob/main/cli/CHANGELOG.md), which also ships in the package.
