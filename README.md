# Praxis Flow

Praxis Flow is a configuration-driven CLI that generates standalone frontend, backend, fullstack, and production-backend repositories. A user’s choices become a validated `praxis.config.json` **intent record**; Praxis resolves maintained modules and composes them atomically into a project.

It does not clone a preassembled Git branch for every template combination. The published `praxiflow` package contains the CLI and its template catalog, while the configuration selects the modules that apply.

Praxis is free and MIT-licensed, and so is **Praxis Pro**, the production-backend project type of the same CLI: "Pro" means production, not a paid tier, and there is no licence key or account. The hero pictures carry their own [NOTICE](NOTICE): their licence is not yet confirmed.

## Start here

- [Configuration-to-project summary](SUMMARY.md) — the short explanation of intent, validation, resolution, ordering, and staging.
- [Technical documentation](docs/index.md) — the source for the [Praxis GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki).
- [Template Agent Guide](docs/template-agent-guide.md) — the bounded-context workflow for changing template behavior.
- [Release guide](RELEASING.md) — verified tagging and npm publishing.
- [Changelog](cli/CHANGELOG.md) — user-visible changes in each `praxiflow` release.
- [Edge-case status](docs/edge-case-status.md) — each finding of the edge-case analysis, and the pull request that closed it.

## Install and run

The CLI needs Node.js 20 or newer. The JavaScript projects it writes need Node.js 22.12 or newer (Astro 22.23.4, Angular 22.22.3), the minimum of their pinned frameworks and Vitest. Pro projects need `pdm` (Django) or `go` (Gin) to install; Praxis checks for every tool it will run before writing anything.

```bash
npm install --global praxiflow
praxiflow
```

Or run without a global install:

```bash
npx praxiflow
```

The builder asks one question at a time, shows the plan (project, stack, deploy targets, package manager, folder and the commands it will run) and asks before writing anything. Each step reports its time, and the run ends with next steps printed outside the frame, so they paste straight into a shell. Errors say what to run: a failed install prints the command that finishes it, a missing tool repeats the command line with the flag that skips its step, and a mistyped command, flag or value names the one probably meant. `praxiflow --help` groups the commands and starts with examples. [What a run looks like](cli/README.md#what-a-run-looks-like) shows the output.

For local development:

```bash
npm install
npm run build:cli
cd cli
npm link
```

## What Praxis can generate

| Project family | Output |
| --- | --- |
| Standard frontend | Next.js, Vite React, Vue, Astro, or Angular with JavaScript/TypeScript support where the framework permits it |
| Standard backend | Express with JavaScript or TypeScript |
| Standard fullstack | A selected frontend plus Express in `frontend/` and `backend/` |
| Praxis Pro | Django/DRF or Go/Gin with any of 29 operational capabilities |

Standard projects can select PostgreSQL or MongoDB, Redis or Memcached, self-hosted, Clerk or Supabase authentication, one of 18 landing-page heroes (Next.js and Vite) or the starter, and deployment files for any combination of Vercel, Netlify, Railway, Render and Docker. Docker writes a Dockerfile per app and a Compose file with the chosen database and cache; full-stack images build from the workspace root and, like the generated CI, install exactly what the committed lockfile pins. The package manager is npm, pnpm, Yarn 1 or Bun; generation stops on Yarn 2 or later. The install root's `package.json` pins the exact release in `packageManager`, and an install with another major stops: npm (with `engine-strict`), pnpm and Yarn 1 through `engines`, Bun through a `preinstall` check. An Express backend ships `openapi/openapi.yaml`, which a generated test keeps in step with its routes, so `praxiflow client` can write a typed client for the frontend. Clerk's backend needs `CLERK_PUBLISHABLE_KEY` as well as `CLERK_SECRET_KEY`; both are in `.env.example`. Background jobs and email are Pro capabilities, not Express options.

Generated projects have been deployed to Vercel, Netlify, Railway and Render, and their Clerk and Supabase sign-in tested against live accounts; [edge-case status](docs/edge-case-status.md#real-deploys-and-first-pushes-21-december-2026) records each run.

Praxis Pro always provides Docker Compose and can add capabilities for authentication, caching, jobs, email, storage, search, realtime, Kafka, observability, Kubernetes, and AWS/Azure/GCP Terraform. Some capabilities add others: autoscaling, high availability and cloud secrets add Kubernetes; edge protection, database resilience and multi-region disaster recovery add Terraform, which needs a cloud. `praxiflow options` lists every capability and what it adds.

Pro images install only what `pdm.lock` or `go.sum` pins. The generated GitHub Actions workflow runs Gitleaks; ruff, mypy, bandit, pip-audit and the tests on PostgreSQL (Django) or gofmt, `go vet`, `go test -race`, golangci-lint (pinned), govulncheck and gosec (Go); Trivy on the Docker image; Checkov with the project's `.checkov.yaml`; a Syft SBOM; and `praxiflow doctor`. It passed on its first push to GitHub on both stacks, with every capability (Kubernetes and Terraform included) and with none. See [Praxis Pro](docs/praxis-pro.md#generated-ci-and-updates).

## How generation works

```text
CLI answers or praxis.config.json
→ schema validation
→ ordered module IDs and capability closure
→ manifest-driven composition in staging
→ standalone generated repository
```

The resolver orders prerequisites before dependants. For example, Redis is resolved before background jobs, so cache configuration and environment keys exist before worker integration is applied. The composer then processes module manifests in that order:

- **Overlays** add framework-native files.
- **Package contributions** merge dependencies and scripts.
- **Environment contributions** extend `.env.example`.
- **Patches** integrate selected features at declared anchors.

All work happens in a temporary staging directory. Praxis publishes the destination only after every contribution succeeds; a package conflict, a missing or ambiguous patch anchor or any other composition error leaves no partial project behind. Dependency installation and `git init` run after that (skip them with `--no-install` and `--no-git`); if one fails, the project is kept and the CLI prints the command to finish. Inside an existing Git repository, `git init` is skipped.

## Configuration files

Use a saved configuration for reproducible generation:

```bash
praxiflow --config praxis.config.json
# from inside a generated project, regenerate into a new folder:
praxiflow --config praxis.config.json --out ../my-app-regenerated
```

```json
{
  "$schema": "https://unpkg.com/praxiflow@1.4.5/schema/praxis.config.schema.json",
  "schemaVersion": 3,
  "praxisVersion": "1.4.5",
  "name": "my-app",
  "projectType": "fullstack",
  "language": "typescript",
  "frontend": {
    "framework": "next",
    "styling": "tailwind-shadcn",
    "ui": { "mode": "starter" }
  },
  "backend": {
    "framework": "express",
    "database": "postgres",
    "auth": "self-hosted",
    "cache": "redis"
  },
  "deployment": ["docker"],
  "packageManager": "npm",
  "modules": [
    "base.workspace",
    "frontend.next",
    "styling.tailwind-shadcn",
    "backend.express",
    "database.postgres",
    "auth.self-hosted",
    "cache.redis",
    "deployment.docker"
  ]
}
```

Installing dependencies and running `git init` are per-run choices (`--no-install`, `--no-git`), so they are not part of the file. Files with `schemaVersion` 1 (Flow) or 2 (Pro) are still read. `praxiflow schema` prints the JSON Schema the `$schema` key points to.

A file can extend team presets, so the team sets the stack once and each service sets only its name: `{ "extends": "../team.praxis.json", "name": "orders" }`. Objects merge key by key and other values are replaced.

## Without prompts, and from an AI agent

Every question in the builder also has a flag (`--type`, `--framework`, `--database`, `--auth`, `--deploy`, `--stack`, `--capabilities`, and the rest; `praxiflow options` lists them), so a project can be created with no terminal and no config file. `--json` prints one machine-readable result or error, and `--dry-run` reports what would be written without writing it.

```bash
praxiflow shop --type fullstack --framework vite --database mongo --pm pnpm --json
praxiflow propose "a booking site for my yoga studio where clients log in"
```

`praxiflow mcp` runs an MCP server with the tools `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` for new projects, and `status`, `add_module`, `doctor`, `doctor_fix`, `diff`, `explain` and `sync` for a project Praxis generated (they take its folder as `project`, and return what the command prints with `--json`). The Claude Code plugin in [`plugin/`](plugin/README.md) adds it with a skill that proposes a configuration from a plain description, explains each choice, previews the files and creates the project.

`praxisVersion` and `modules` (the resolved module list) are provenance: they tie the file to the release that wrote it, and modules are always resolved again when the file is loaded. The generated repository is independent at runtime: Praxis is a generator, not an application dependency.

Every generated repository also carries `AGENTS.md` (commands, the rules CI enforces, the `@praxis:` anchors, the extension rules for its stack, and "Changing the foundation": the version-pinned `npx praxiflow@<version>` commands and the modules this project can still add), a one-line `CLAUDE.md` that points Claude Code at it, and `ARCHITECTURE.md` (request flow, startup and shutdown order, configuration, and what each composed module contributed). Its README links both and prints `npx praxiflow@<version> --config praxis.config.json --out <dir>` for regenerating with the same version.

## After day one

Run these inside a generated project (each has `--help`):

```bash
praxiflow                            # status: architecture, drift, stale agent files, the next command
praxiflow verify --fast              # format, lint, type check, architecture, contracts, doctor, tests
praxiflow sync                       # regenerate AGENTS.md, ARCHITECTURE.md, folder notes from praxis.architecture.json
praxiflow explain src/modules/users/service.ts   # layer, rules, imports and generator for a path
praxiflow add cache.redis            # add one module with the same wiring create would write
praxiflow doctor                     # compare the project with praxis.config.json; non-zero exit for CI
praxiflow doctor --fix               # known fixes, files newer templates write; record fingerprints
praxiflow diff                       # regenerate the foundation in a temp folder and show what changed
praxiflow client openapi.yaml --out src/api   # typed TypeScript client from an OpenAPI file
```

`add` only adds: it does not replace a module (Memcached with Redis, Clerk with Supabase), remove one or change the project type. `doctor` and `diff` use `praxis.fingerprints.json`, the SHA-256 of every file as Praxis wrote it, to tell your edits from template changes, so they stay exact when a later Praxis version runs them. `doctor` also flags known defects of older releases from [`cli/module-changelog.json`](cli/module-changelog.json); `doctor --fix` repairs them where the files are still as Praxis wrote them, creates files newer templates write that the project never had (such as an older Express backend's `openapi/openapi.yaml`), never over an existing file, and records fingerprints for projects from before them, 1.4.4 and earlier included. Every generated CI workflow runs it with the Praxis version recorded in `praxis.config.json` (the step passes with a notice until that version is on npm). See [After day one](docs/extending-generated-projects.md#after-day-one-add-doctor-diff-and-client). [CLI commands](docs/cli-commands.md) describes `verify`, `sync`, `explain`, `status`, shell completion (`praxiflow completion bash|zsh|fish`) and the exit codes: 0 success, 1 problems found, 2 usage (outside a project included), 3 a missing tool, 4 a composition conflict (`add` included), 5 a failed install or `git init` (the project is kept), 130 interrupted.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `cli/` | Publishable generator, templates, UI catalog, and generator tests |
| `web/` | Independently deployed public website; its questionnaire reads `web/lib/cli-options.json`, the output of `praxiflow options --json` |
| `docs/` | Canonical Markdown source for the GitHub Wiki |
| `plugin/` | Claude Code plugin: the `praxiflow` skill and MCP server wiring |
| `scripts/` | Documentation validation, context resolution, Wiki rendering, the website options export and the owner-run look-alike name registration |

## Checks

```bash
npm run docs:check
npm --workspace cli test
npm run build:cli
npm run web:options:check   # the website questionnaire matches the CLI
npm run build:web
```

The context resolver is available for focused template work:

```bash
node scripts/resolve-template-context.mjs --config /path/to/praxis.config.json
```

For detailed architecture, runtime ownership, extension points, and verification boundaries, continue in the [technical documentation](docs/index.md).
