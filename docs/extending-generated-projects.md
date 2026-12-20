# Extending generated projects

Generated repositories are owned by their users. Extend them using their framework's native patterns while preserving the lifecycle and infrastructure contracts recorded in `praxis.config.json`.

Every generated project carries this guidance itself. `AGENTS.md` (with a one-line `CLAUDE.md` that points to it) lists the commands, the rules CI enforces, the `@praxis:` anchors, and the rules below for the chosen stack only. `ARCHITECTURE.md` maps the request flow, startup and shutdown order, configuration, and the modules that were composed. See [Agent files in generated projects](#agent-files-in-generated-projects).

## First inspection

1. Read `AGENTS.md`, then `ARCHITECTURE.md`.
2. Read `praxis.config.json`. It records the Praxis version and the resolved module list.
3. Identify runtime entry points and selected integrations.
4. Read health/readiness/shutdown behavior.
5. Inspect Compose/Kubernetes/Terraform only if present.
6. Run the generated repository's tests before changing behavior.

From a Praxis checkout, the [agent context](template-agent-guide.md) resolver returns the architecture pages behind those files.

The bullets in the stack sections below are copied verbatim into each generated `AGENTS.md`; `cli/tests/agentDocs` fails if the two drift.

## Standard frontend

- Follow the framework's own conventions for routes, pages and components.
- Use the design tokens in the theme file and the rules in DESIGN.md instead of one-off colours, fonts or spacing.
- Keep one UI component tree; in Next.js and Vite projects, add shadcn/ui components with the shadcn CLI so they land in it through the @/ alias.
- Never put a secret in a frontend environment variable: every variable with a public prefix is sent to the browser.

## Standard Express

- Keep routes thin; put reusable policy in services.
- Isolate each external integration behind a small module.
- Register initialization in the startup block and cleanup as a shutdown task, so a failed startup rolls back what it opened.
- Do not connect clients during module import if failure cannot be rolled back.
- Cover new routes with a test beside the health smoke test; it imports the app with START_SERVER=false and needs no running services.

## Django/DRF

- Create bounded Django applications or focused core modules.
- Keep settings environment-specific: shared values in the base settings, overrides in development, production and test.
- Keep views transport-oriented; put permission and domain policy in explicit, testable code.
- Make every schema change through a migration and commit it.
- Add Celery tasks only when the worker and broker topology exists.

## Go/Gin

- Keep handlers transport-oriented and services policy-oriented.
- Keep persistence behind narrow typed interfaces defined where they are used.
- Wire implementations explicitly in the command entry points; there is no container or plugin discovery.
- Close every constructed dependency, in reverse order of construction.
- Update sqlc queries and migrations together.

## Full-stack workspace

- Put browser code and public environment variables in the frontend package.
- Put secrets, persistence, auth middleware and cache clients in the backend package.
- Keep the contract between the packages explicit over HTTP; neither imports the other's source.

## Infrastructure

- Compose is local topology; do not treat it as cloud provisioning.
- Kubernetes owns workloads and rollout behavior; keep probes aligned with application semantics.
- Terraform owns cloud resources/state; do not place application migration or secret values in Terraform source.
- Changes crossing application and infrastructure layers require tests/evidence in every affected layer.

A generated `AGENTS.md` includes each infrastructure bullet only when that layer exists in the project.

## Agent files in generated projects

`cli/src/agentDocs` renders these files inside the staging folder, after every module has been applied and before the atomic rename, so they describe the files that were actually written:

| File | Contents |
| --- | --- |
| `AGENTS.md` | Stack; commands for the chosen package manager, read from each `package.json`, the Makefile and the generated CI workflow; the CI checks and what each one enforces; each `@praxis:` anchor with its file, purpose and whether a Praxis module patches it (load-bearing); the extension rules above for the chosen stack; Supabase access-rule (RLS) guidance when Supabase auth is selected; how to regenerate with the same Praxis version |
| `CLAUDE.md` | One line that imports `AGENTS.md`, so Claude Code reads it |
| `ARCHITECTURE.md` | Directory map; request flow and startup/shutdown order quoted from the generated entry points; configuration and environment files with their keys; Compose, Kubernetes and Terraform presence; each composed module and the files, packages, environment keys and patches it contributed; links to the Praxis architecture pages for those modules |
| `README.md` | A section linking the two files above and the `npx praxiflow@<version> --config praxis.config.json --out <dir>` command that regenerates the project |

Every path these files name exists in the project and every command they print is defined in it; `cli/tests/agentDocs/agentDocs.test.ts` checks both for representative Flow and Pro configurations.

## Updating Praxis instead of one output

If the improvement belongs in future generated projects, change the relevant manifest/overlays and contract tests in Praxis. Preserve selectors and patch anchors, regenerate representative outputs, and verify unselected configurations remain clean. Start with the [Template Agent Guide](template-agent-guide.md).
