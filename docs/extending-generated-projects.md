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

## Adding a module and checking for drift

Add a database, auth provider, cache, deployment target or Pro capability with `praxiflow add <module>` instead of wiring it by hand: it applies the module's manifest at the `@praxis:` anchors, with the same validation as create, and updates `praxis.config.json`. Keep the anchors; `add` needs each exactly once. `praxiflow doctor` reports missing module files, removed anchors and config-versus-code drift, and `praxiflow diff` shows what changed relative to the foundation. Details are under [After day one](#after-day-one-add-doctor-diff-and-client).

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
| `AGENTS.md` | Stack; commands for the chosen package manager, read from each `package.json`, the Makefile and the generated CI workflow; the CI checks and what each one enforces; each `@praxis:` anchor with its file, purpose and whether a Praxis module patches it (load-bearing); the extension rules above for the chosen stack; Supabase access-rule (RLS) guidance when Supabase auth is selected; "Changing the foundation": the pinned `npx praxiflow@<version>` commands `add`, `doctor`, `diff`, `client` and `mcp` with when to use each, and the modules `add` accepts for this exact project (worked out with the same validation and compatibility rules `add` applies, so modules already present or whose slot is taken are left out); how to regenerate with the same Praxis version. In a Next.js frontend project it ends with the blocks `next dev` would append (see below) |
| `CLAUDE.md` | One line that imports `AGENTS.md`, so Claude Code reads it |
| `ARCHITECTURE.md` | Directory map; request flow and startup/shutdown order quoted from the generated entry points; configuration and environment files with their keys; Compose, Kubernetes and Terraform presence; each composed module and the files, packages, environment keys and patches it contributed; links to the Praxis architecture pages for those modules |
| `README.md` | A section linking the two files above and the `npx praxiflow@<version> --config praxis.config.json --out <dir>` command that regenerates the project |

Every path these files name exists in the project and every command they print is defined in it; `cli/tests/agentDocs/agentDocs.test.ts` checks both for representative Flow and Pro configurations, and that every module listed under "Modules you can add" is one `add` accepts and every one it accepts is listed. After `praxiflow add`, `AGENTS.md` is regenerated with the rest of the foundation, so the stack and the list of addable modules follow the change.

### Files a framework rewrites

Next.js writes some files itself. Praxis ships them in the form Next.js 16.5 writes them, so the first `next build` changes nothing:

- `tsconfig.json` with the `next` plugin and `.next/types` and `.next/dev/types` included, formatted as Next.js formats it;
- `next-env.d.ts` as `next build` writes it (`next dev` writes a variant importing `.next/dev/types`);
- in a full-stack project, `frontend/AGENTS.md` holding exactly the managed blocks `next dev` writes (agent rules and upgrade reminders); in a Next.js frontend project the same blocks end the root `AGENTS.md`, where `next dev` would append them. The text lives in `cli/src/agentDocs/frameworks.ts`, pinned to the Next.js version `frontend.next` installs.

`doctor`, `diff` and `add` treat these files as partly owned by Next.js (`cli/src/lifecycle/framework.ts`): any content of `next-env.d.ts`, a `tsconfig.json` that differs only by Next's additions or formatting, and changed, added or removed `<!-- BEGIN:nextjs-agent-* -->` blocks are not drift, and a deleted `next-env.d.ts` or `frontend/AGENTS.md` is not a missing file, because Next.js writes them again. Any other edit to these files is still reported. `add` takes the new foundation's `AGENTS.md` and keeps the Next.js blocks the project has.

## Updating Praxis instead of one output

If the improvement belongs in future generated projects, change the relevant manifest/overlays and contract tests in Praxis. Preserve selectors and patch anchors, regenerate representative outputs, and verify unselected configurations remain clean. Start with the [Template Agent Guide](template-agent-guide.md).

## After day one: add, doctor, diff and client

`praxiflow` keeps working on a project after it is generated. Four commands run inside a generated repository (or take its folder) and use the same templates, manifests and `@praxis:` anchors that composed it. Each prints plain text, takes `--help`, and is safe to run from CI or an agent.

| Command | What it does | Exit code |
| --- | --- | --- |
| `praxiflow add <module>` | Applies one module to the project as if it had been chosen at create time | 0 on success, 1 on a conflict, 2 on a usage error |
| `praxiflow doctor [dir]` | Checks the project against `praxis.config.json` | 1 when it finds a problem |
| `praxiflow diff [dir]` | Shows what changed relative to a freshly generated foundation | 0, or 1 with `--exit-code` when anything changed |
| `praxiflow client <openapi> --out <dir>` | Writes a typed TypeScript client from an OpenAPI 3.0 or 3.1 file | 1 on an unreadable or unsupported description |

Because `add`, `doctor`, `diff` and `client` are commands, a project with one of those names is created with the `create` alias: `praxiflow create doctor --quick`.

### praxiflow add

```bash
praxiflow add cache.redis            # a Flow module
praxiflow add redis                  # the same, by its short name
praxiflow add auth.self-hosted
praxiflow add deployment.docker
praxiflow add sentry                 # a Pro capability (pro.capability.sentry)
praxiflow add disaster-recovery --cloud aws   # implies Terraform, which needs a cloud
praxiflow add cache.redis --dry-run --json
```

`add` builds the configuration the project would have had with the module and validates it exactly as create does: known values, compatibility rules (self-hosted auth needs a database, Vercel needs a frontend, Terraform needs a cloud), Pro capability implications, and the per-target name rules. It only adds. A slot that already holds another module (`cache.memcached` when asking for `cache.redis`) or a different project type is refused, because that means removing code. A module that is already present, directly or implied by another capability, is reported and nothing changes.

Both configurations are then composed into temporary folders, and every file that differs between the two foundations is brought forward:

- A file the project still has exactly as the old foundation wrote it takes the new foundation's content. An untouched project therefore ends up byte for byte what create writes today; the contract test `cli/tests/lifecycle/addMatrix.test.ts` checks this for every Flow module on four bases and for a sample of Pro capabilities on both stacks (all 29 with `PRAXIS_FULL_ADD_MATRIX=1`).
- A file edited since generation receives only the new module's contributions, with the composer's rules: overlay files never overwrite a different file, each patch needs its anchor exactly once (a removed or duplicated `@praxis:` anchor stops the run; an anchor line a formatter re-indented, as `go mod tidy` does in `go.mod`, still matches), a dependency or script with a different value is a conflict, and `.env.example` entries are merged. A patch to a rewritten README whose target text is gone is documentation, not wiring: it is skipped with a note.
- A file edited since generation that the change would have to take something out of (for example `Dockerfile.backend` when a database replaces the database-less variant) is a conflict. Undo the edits to that file or wire the module by hand.

Nothing is written until every file has been computed. The results are staged in `.<name>.praxis-add-*` beside the project and swapped in file by file; the originals are kept until every rename has succeeded, and any failure restores them. `praxis.config.json` is updated in the same swap: only the fields the module changes are rewritten, `praxisVersion` keeps the version that wrote the foundation, and fields this version does not know are kept. Afterwards `add` runs the project's install command (skip it with `--no-install`) and lists new environment variables to copy into `.env`.

Modules: `database.*`, `auth.*`, `cache.*`, `deployment.*` and, for Next.js and Vite starters, `ui.<hero>` on Flow; every capability (`pro.capability.<name>` or the bare name), `pro.kubernetes` and `pro.terraform.<cloud>` on Pro.

### praxiflow doctor

```bash
praxiflow doctor                     # in the project
praxiflow doctor path/to/project --json
praxiflow doctor --strict            # warnings fail too
praxiflow doctor --ignore "src/app/page.tsx"   # a file removed on purpose
```

`doctor` composes the recorded configuration into a temporary folder and compares the project with it:

| Check | Severity |
| --- | --- |
| `praxis.config.json` missing or invalid | error |
| Every file a module writes is present; all of a module's files missing is reported as the config listing a module the code no longer has | error |
| Every `@praxis:` anchor in the foundation occurs exactly once | error |
| Each listed module's wiring (patched code) and dependencies are still there | error (warning for Markdown) |
| Module scripts and `.env.example` keys, README and other Praxis-written files | warning |
| A module whose files are all present although the config does not list it | warning |
| `praxisVersion` newer than the running CLI | warning; older is a note |
| Known defects from the module changelog | error |

When the project was written by another Praxis version (or one that did not record it), the per-file comparisons cannot tell template changes between versions from changes to the project, so they are folded into one `foundation-changed` warning whose `details` (in `--json`) list them. Missing modules, duplicated anchors and known defects still fail. Pin the version in CI, `npx praxiflow@<praxisVersion> doctor`, for the exact check.

The module changelog, [`cli/module-changelog.json`](../cli/module-changelog.json), is keyed by module. An entry applies when the project uses the module, its `praxisVersion` is missing or at most `affectedThrough`, and every `detect` pattern matches the named file; a project in the version range whose file no longer matches (fixed by hand) is not flagged. It records F1 (the Prisma config that breaks `prisma generate`, `database.postgres` and `database.mongo`) and F2 (`CONN_MAX_AGE` with psycopg pooling, `pro.django`) for projects written by Praxis 1.4.4 and earlier. When a template fix leaves already-generated projects broken, add an entry there.

Every generated `.github/workflows/ci.yml` (Flow and Pro) ends with a `Praxis doctor` step. It reads `praxisVersion` from `praxis.config.json` and runs `npx --yes praxiflow@<that version> doctor`, so CI checks with the exact version that wrote the project, including after `add`. Until that version is on the npm registry (`npm view praxiflow@<version> version` finds nothing, as for 1.4.5 before it is published), the step prints a GitHub `::notice` and passes instead of failing. The project's `AGENTS.md` says the same. Versions before 1.4.5 have no `doctor` command and never wrote this step.

### praxiflow diff

```bash
praxiflow diff                       # unified diffs, foundation first
praxiflow diff --stat                # names and line counts
praxiflow diff --json --exit-code
```

`diff` regenerates `praxis.config.json` into a temporary folder and compares it with the project. Generation is deterministic, so with the Praxis version that wrote the project every difference is a change made since day one; with another version, `diff` says so and names `npx praxiflow@<praxisVersion> diff` for an exact baseline. Files the project's `.gitignore` skips (dependencies, builds) are left out unless the foundation has them, lockfiles are listed by name, files that hold secrets (`.env`, `.env.local`) are listed without their contents, and what Next.js rewrites by itself is not reported (see [Files a framework rewrites](#files-a-framework-rewrites)).

### MCP tools

`praxiflow mcp` exposes the same commands to agents as the tools `add_module` (`project`, `module`, optional `cloud`, `dryRun`, and `install`, which defaults to false), `doctor` (`project`, `strict`, `ignore`) and `diff` (`project`, `stat`). `project` is the generated project's folder, or any folder inside it, relative to the server's working directory. Each returns the same JSON as the command's `--json`; `diff` adds `changed`, and `add_module` adds `nextSteps`. A failing doctor check is a result with `ok: false`, not a tool error. Tool errors carry `error.code`: `project_not_found`, `usage` (unknown module, or one `add` refuses for this project), `add_conflict` (with `problems`; nothing was written) or `install_failed`. `cli/tests/mcp/server.test.ts` drives them through a scripted JSON-RPC client.

### praxiflow client

```bash
praxiflow client openapi/openapi.yaml --out ../web/src/api
```

`client` writes `index.ts` with a type per `components.schemas` entry, an argument type per operation, and `createClient({ baseUrl, headers?, fetch? })` whose methods return typed promises and throw `ApiError` (with `status` and the parsed `body`) outside 2xx. It prints the `createClient` call with the description's first server URL. It reads only the local file: remote `$ref`s are refused, so it never touches the network. YAML anchors, aliases and tags are refused too; convert such a file to JSON. It will not overwrite an `index.ts` it did not generate unless `--force` is given.

This is how a Flow frontend and a Praxis backend share a contract. The Flow Express backend and both Pro stacks ship `openapi/openapi.yaml` describing every route the API serves, and the generated READMEs and `AGENTS.md` give the command. For a separate backend project, run it from the folder that holds both projects:

```bash
npx praxiflow client <backend>/openapi/openapi.yaml --out frontend/src/api
```

In a Flow full-stack workspace, run it from the workspace root; the client goes beside the frontend's own API helper (`frontend/lib/api-client` for Next.js):

```bash
npx praxiflow client backend/openapi/openapi.yaml --out frontend/src/api
```

- **Express:** the file is written by hand. Every module that adds a route (`auth.self-hosted`, `auth.clerk`, `auth.supabase`, `cache.redis`, `cache.memcached`) also patches its operation in at the same three `# @praxis:openapi-*` anchors as Go. The generated `test/openapi.test.ts` (or `.js`) imports `app` with `START_SERVER=false`, walks Express's router stack and fails when its routes and the file's paths disagree; it runs in `npm test` and CI. See [Express architecture](express-architecture.md#api-contract).

- **Go:** the file is written by hand. Every capability that adds a route (`jwt-auth`, `fine-grained-auth`, `social-auth`, `realtime`, `prometheus`) also patches its operation in at the `# @praxis:openapi-paths`, `# @praxis:openapi-schemas` and `# @praxis:openapi-components` anchors, so `praxiflow add` keeps it in step. The generated `internal/httpserver/openapi_test.go` (`TestOpenAPIDescribesEveryRoute`) compares gin's route table with the file's paths and fails when they disagree.
- **Django:** drf-spectacular generates the file from the views; the health views carry explicit `@extend_schema` annotations, so it reports no warnings. `pdm run schema` rewrites it (`python manage.py openapi`, which runs `spectacular --validate --fail-on-warn`), and CI runs `pdm run schema-check`, which fails when the committed file is stale or drf-spectacular warns. The generated file matches what drf-spectacular writes for the composed capabilities (`jwt-auth` patches in its token endpoints).

Authoritative code: [`cli/src/lifecycle`](../cli/src/lifecycle) and `planProject` / `applyContributions` in [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts). Tests: [`cli/tests/lifecycle`](../cli/tests/lifecycle).
