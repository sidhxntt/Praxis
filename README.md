# Praxis Flow

Praxis Flow is a configuration-driven CLI that generates standalone frontend, backend, fullstack, and production-backend repositories. A user’s choices become a validated `praxis.config.json` **intent record**; Praxis resolves maintained modules and composes them atomically into a project.

It does not clone a preassembled Git branch for every template combination. The published `praxiflow` package contains the CLI and its template catalog, while the configuration selects the modules that apply.

## Start here

- [Configuration-to-project summary](SUMMARY.md) — the short explanation of intent, validation, resolution, ordering, and staging.
- [Technical documentation](docs/index.md) — the source for the [Praxis GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki).
- [Template Agent Guide](docs/template-agent-guide.md) — the bounded-context workflow for changing template behavior.
- [Release guide](RELEASING.md) — verified tagging and npm publishing.

## Install and run

```bash
npm install --global praxiflow
praxiflow
```

Or run without a global install:

```bash
npx praxiflow
```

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
| Praxis Pro | Django/DRF or Go/Gin with selected operational capabilities |

Standard projects can select PostgreSQL or MongoDB, Redis or Memcached, authentication, landing-page styles, and deployment files for Vercel, Railway, Render, or Docker. Praxis Pro always provides Docker Compose and can add capabilities for caching, jobs, observability, security, Kubernetes, and AWS/Azure/GCP Terraform.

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

All work happens in a temporary staging directory. Praxis publishes the destination only after every contribution succeeds; an undeclared collision or missing patch anchor leaves no partial project behind.

## Configuration files

Use a saved configuration for reproducible generation:

```bash
praxiflow --config praxis.config.json
# from inside a generated project, regenerate into a new folder:
praxiflow --config praxis.config.json --out ../my-app-regenerated
```

```json
{
  "$schema": "https://unpkg.com/praxiflow@1.4.2/schema/praxis.config.schema.json",
  "schemaVersion": 3,
  "praxisVersion": "1.4.2",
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

`praxiflow mcp` runs an MCP server with the tools `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project`. The Claude Code plugin in [`plugin/`](plugin/README.md) adds it with a skill that proposes a configuration from a plain description, explains each choice, previews the files and creates the project.

`praxisVersion` and `modules` (the resolved module list) are provenance: they tie the file to the release that wrote it, and modules are always resolved again when the file is loaded. The generated repository is independent at runtime: Praxis is a generator, not an application dependency.

Every generated repository also carries `AGENTS.md` (commands, the rules CI enforces, the `@praxis:` anchors, and the extension rules for its stack), a one-line `CLAUDE.md` that points Claude Code at it, and `ARCHITECTURE.md` (request flow, startup and shutdown order, configuration, and what each composed module contributed). Its README links both and prints `npx praxiflow@<version> --config praxis.config.json --out <dir>` for regenerating with the same version.

## Repository layout

| Path | Responsibility |
| --- | --- |
| `cli/` | Publishable generator, templates, UI catalog, and generator tests |
| `web/` | Independently deployed public website |
| `docs/` | Canonical Markdown source for the GitHub Wiki |
| `scripts/` | Documentation validation, context resolution, and Wiki rendering |

## Documentation checks

```bash
npm run docs:check
npm --workspace cli test
npm run build:cli
```

The context resolver is available for focused template work:

```bash
node scripts/resolve-template-context.mjs --config /path/to/praxis.config.json
```

For detailed architecture, runtime ownership, extension points, and verification boundaries, continue in the [technical documentation](docs/index.md).
