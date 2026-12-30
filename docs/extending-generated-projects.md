# Extending generated projects

Generated repositories are owned by their users. Extend them using their framework's native patterns while preserving the lifecycle and infrastructure contracts recorded in `praxis.config.json`.

Every generated project carries its own guidance. `AGENTS.md` (with a one-line `CLAUDE.md` that points to it) lists the commands, the rules CI enforces and the `@praxis:` anchors. `ARCHITECTURE.md` explains how the project is laid out. See [Agent files in generated projects](#agent-files-in-generated-projects).

## First inspection

1. Read `AGENTS.md`, then `ARCHITECTURE.md`.
2. Read `praxis.config.json`. It records the Praxis version and the resolved module list.
3. Identify runtime entry points and selected integrations.
4. Read health/readiness/shutdown behavior.
5. Inspect Compose/Kubernetes/Terraform only if present.
6. Run the generated repository's tests before changing behavior.

From a Praxis checkout, the [agent context](template-agent-guide.md) resolver returns the architecture pages behind those files.

The "Standard frontend" bullets below are copied verbatim into a frontend-only project's `AGENTS.md`. A project with a backend gets the rules in its `praxis.architecture.json` instead (see [Agent files in generated projects](#agent-files-in-generated-projects)). `cli/tests/agentDocs/sources.test.ts` fails if the stack sections below drift from the CLI's copy (`cli/src/agentDocs/knowledge.ts`). A generated Gin project uses pgx with hand-written SQL, not sqlc, so the sqlc bullet under Go/Gin does not apply to it.

## Adding a module and checking for drift

Add an auth provider, a capability, infrastructure, a deployment target or a landing-page template with `praxiflow add <module>` instead of wiring it by hand: it applies the module's manifest at the `@praxis:` anchors, with the same validation as create, and updates `praxis.config.json`. Keep the anchors; `add` needs each exactly once. Where you have rewritten an ordinary line a module changes, `add` does the rest and returns that change as a step with its code; `doctor` and `verify` report the module until the step is done. `praxiflow doctor` reports missing module files, removed anchors and config-versus-code drift, and `praxiflow diff` shows what changed relative to the foundation. Both use `praxis.fingerprints.json`, the SHA-256 of every file as Praxis wrote it, to tell your edits from template changes in later Praxis versions; commit it and do not edit it. Details are under [After day one](#after-day-one-add-doctor-diff-and-client).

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

## Agent files in generated projects

These files are rendered inside the staging folder, after every module has been applied and before the atomic rename.

For a project with a backend, `foundation.core` (`cli/src/foundation`) writes them from the architecture record, `praxis.architecture.json`: `AGENTS.md` has the stack, commands, generators, layers, rules, contracts, `@praxis:` anchors, enforcement and folder notes, and `ARCHITECTURE.md` the layout, layers, dependency rules, stack conventions, contracts, anchors, capabilities, enforcement and decisions. `praxiflow sync` rewrites them.

For a frontend-only project, `cli/src/agentDocs` renders them from the files that were actually written:

| File | Contents |
| --- | --- |
| `AGENTS.md` | Stack; commands for the chosen package manager, read from each `package.json`, the Makefile and the generated CI workflow; the CI checks and what each one enforces; each `@praxis:` anchor with its file, purpose and whether a Praxis module patches it (load-bearing); the "Standard frontend" rules above; "Changing the foundation": the pinned `npx praxiflow@<version>` commands `add`, `doctor`, `diff`, `client` and `mcp` with when to use each, and the modules `add` accepts for this exact project (worked out with the same validation and compatibility rules `add` applies, so modules already present or whose slot is taken are left out); how to regenerate with the same Praxis version. In a Next.js frontend project it ends with the blocks `next dev` would append (see below) |
| `CLAUDE.md` | One line that imports `AGENTS.md`, so Claude Code reads it |
| `.mcp.json` | Written for every project: the `praxis-docs` (documentation, read-only) and `praxiflow` (this version's commands as tools) MCP servers. See [The agent foundation](agent-foundation.md#agent-files) |
| `ARCHITECTURE.md` | Directory map; request flow and startup/shutdown order quoted from the generated entry points; configuration and environment files with their keys; Compose, Kubernetes and Terraform presence; each composed module and the files, packages, environment keys and patches it contributed; links to the Praxis architecture pages for those modules |
| `README.md` | A section linking the two files above and the `npx praxiflow@<version> --config praxis.config.json --out <dir>` command that regenerates the project |

`cli/tests/agentDocs/agentDocs.test.ts` checks, for representative frontend-only configurations, that every path these files name exists in the project and every command they print is defined in it, and that every module listed under "Modules you can add" is one `add` accepts and every one it accepts is listed; for backends it checks the files against the architecture record. After `praxiflow add`, `AGENTS.md` is regenerated with the rest of the foundation, so it follows the change.

### Files a framework rewrites

Frameworks write some files by themselves. Each frontend module declares its own in its manifest (`rewrites`, see [Framework rewrites](manifest-system.md#framework-rewrites)), and `doctor`, `diff` and `add` honour that list through [`cli/src/lifecycle/framework.ts`](../cli/src/lifecycle/framework.ts). The lists come from generating a project for each framework and language (frontend-only and full-stack), committing it, then running install, `build`, `dev`, `lint` and `test` and listing every file that changed or appeared:

| Framework | Written by itself | Rule |
| --- | --- | --- |
| Next.js | `next-env.d.ts` (`next dev` and `next build` write different forms) | owned |
| Next.js | `tsconfig.json`: the `next` plugin and `.next/types`, `.next/dev/types` added, file reformatted | next-tsconfig |
| Next.js | the `<!-- BEGIN:nextjs-agent-* -->` blocks in `AGENTS.md` | next-agents-blocks |
| Next.js | `.next/` (build output, Turbopack cache) | owned |
| Vite (React) | `vite.config.*.timestamp-*.mjs`: Vite 8 bundles the config into `node_modules/.vite-temp` and deletes it, and writes it beside `vite.config` only when that folder cannot be written | owned |
| Vue | `tsconfig.tsbuildinfo` (TypeScript: `vue-tsc -b` in `npm run build`), and the Vite file above | owned |
| Astro | `.astro/` (`types.d.ts`, `content.d.ts`, `settings.json`, and `dev.json`, `dev.log` from the background `astro dev` server) | owned |
| Angular | `.angular/` (the build cache of `ng build`, `ng serve` and `ng test`) | owned |

Some backend modules declare their own the same way: `server.express` (`src/generated/`), `serverless.convex` (`convex/_generated/`, `.convex/`, `.env.local`) and `serverless.supabase` (`supabase/.temp/`, `supabase/.branches/`).

Nothing else changed: Astro 7 does not write `src/env.d.ts` (its types live in `.astro/`), `ng` does not touch `tsconfig.json`, and no template uses `components.d.ts` or `auto-imports.d.ts`. Each generated `.gitignore` already skips the caches; the manifest list holds even when a project's `.gitignore` does not, which `cli/tests/lifecycle/framework.test.ts` checks for every framework, language and layout.

Praxis ships the Next.js files in the form Next.js 16.5 writes them, so the first `next build` changes nothing:

- `tsconfig.json` with the `next` plugin and `.next/types` and `.next/dev/types` included, formatted as Next.js formats it;
- `next-env.d.ts` as `next build` writes it (`next dev` writes a variant importing `.next/dev/types`);
- in a full-stack project, `frontend/AGENTS.md` holding exactly the managed blocks `next dev` writes (agent rules and upgrade reminders); in a Next.js frontend project the same blocks end the root `AGENTS.md`, where `next dev` would append them. The text lives in `cli/src/agentDocs/frameworks.ts`, pinned to the Next.js version `frontend.next` installs.

An `owned` file is never drift, whatever its content, and its absence is not a missing file. `tsconfig.json` that differs only by Next's additions or formatting is not drift, and changed, added or removed Next.js blocks in `AGENTS.md` are not drift; a deleted `frontend/AGENTS.md` is not a missing file, because Next.js writes it again. Any other edit to these files is still reported. `add` takes the new foundation's `AGENTS.md` and keeps the Next.js blocks and the `owned` files the project has.

## Updating Praxis instead of one output

If the improvement belongs in future generated projects, change the relevant manifest/overlays and contract tests in Praxis. Preserve selectors and patch anchors, regenerate representative outputs, and verify unselected configurations remain clean. Start with the [Template Agent Guide](template-agent-guide.md).

## After day one: add, doctor, diff and client

`praxiflow` keeps working on a project after it is generated. These commands run inside a generated repository (or take its folder) and use the same templates, manifests and `@praxis:` anchors that composed it. Each takes `--help`; all but `view` print plain text and are safe to run from CI or an agent. `praxiflow` alone inside a project shows its status and the command to run next; `verify`, `sync`, `explain`, `status` and every exit code are described in [CLI commands](cli-commands.md).

| Command | What it does | Exit code |
| --- | --- | --- |
| `praxiflow add <module>` | Applies one module to the project as if it had been chosen at create time | 0 on success, 1 when the module was added and steps are left to do by hand, 2 on a usage error or outside a project, 4 on a conflict (nothing written), 5 when the install afterwards fails (the module is kept) |
| `praxiflow doctor [dir]` | Checks the project against `praxis.config.json` and reports stale agent files; with `--fix`, applies known fixes to unedited files and records fingerprints | 1 when it finds a problem |
| `praxiflow sync` | Regenerates `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes and the enforcement config from `praxis.architecture.json` and the feature folders; leaves files you edited unless `--force` | 0; 2 without a record |
| `praxiflow explain <path>` | The layer, rules, imports, generator and docs for a path | 0; 2 outside the project or without a record |
| `praxiflow status` | The project at a glance and the command to run next | 0 |
| `praxiflow upgrade` | Moves the project onto this Praxis version's foundation: applies only fingerprint-exact changes and lists the rest; `--dry-run` writes nothing | 0; 2 on a usage error or outside a project |
| `praxiflow view` | A read-only dashboard of the project in the browser | 0; 2 outside a project |
| `praxiflow diff [dir]` | Shows what changed relative to a freshly generated foundation | 0, or 1 with `--exit-code` when anything changed |
| `praxiflow client <openapi> --out <dir>` | Writes a typed TypeScript client from an OpenAPI 3.0 or 3.1 file | 1 on an unreadable or unsupported description |

Because `add`, `doctor`, `diff`, `client`, `sync`, `explain`, `status`, `upgrade`, `view` and `verify` are commands, a project with one of those names is created with the `create` alias: `praxiflow create doctor --quick`.

### praxiflow add

```bash
praxiflow add cache.redis            # redis-cache on Express (its 1.x ID)
praxiflow add redis                  # the same, by its short name
praxiflow add auth.jwt               # the built-in JWT accounts (1.x: auth.self-hosted)
praxiflow add deployment.docker
praxiflow add sentry                 # a capability, by its bare ID (capability.sentry; pro.capability.sentry also works)
praxiflow add capability.background-jobs      # Express: the worker, Redis, Compose and Kubernetes services
praxiflow add auth.social                     # Express: social sign-in beside the API's own accounts
praxiflow add infra.kubernetes                # Express: Kubernetes manifests
praxiflow add disaster-recovery --cloud aws   # implies Terraform, which needs a cloud
praxiflow add cache.redis --dry-run --json
```

`add` builds the configuration the project would have had with the module and validates it exactly as create does: known values, compatibility rules (Vercel and Netlify need a frontend, Terraform needs a cloud, a platform refuses what it manages), capability implications, and the per-target name rules. It only adds: there is no command to remove a module. A slot that already holds another module (Clerk when asking for Supabase Auth) or a different shape or stack is refused, because that means removing code. A module that is already present, directly or implied by another capability, is reported and nothing changes.

Both configurations are then composed into temporary folders, and every file that differs between the two foundations is brought forward:

- A file the project still has exactly as the old foundation wrote it takes the new foundation's content. An untouched project therefore ends up byte for byte what create writes today, apart from its decision records (below); the contract test `cli/tests/lifecycle/addMatrix.test.ts` checks this for every frontend and Express module on four bases and for a sample of capabilities on Django and Gin (all 29 with `PRAXIS_FULL_ADD_MATRIX=1`).
- A file edited since generation receives only the new module's contributions, with the composer's rules: overlay files never overwrite a different file, each patch needs its anchor exactly once (a removed or duplicated `@praxis:` anchor stops the run; an anchor line a formatter re-indented, as `go mod tidy` does in `go.mod`, still matches), a dependency or script with a different value is a conflict, and `.env.example` entries are merged. A patch to a rewritten README whose target text is gone is documentation, not wiring: it is skipped with a note.
- A file edited since generation that the change would have to take something out of (for example `Dockerfile.backend` when a database replaces the database-less variant) is a conflict. Undo the edits to that file or wire the module by hand.
- **Terraform an earlier Praxis wrote.** Terraform refuses every file of a folder when one refers to a name none declares. So `add` compares the names its files use (variables, locals, resources, data sources, modules, provider aliases, and the outputs and variables in `docs/disaster-recovery.md`) with what the project's `infra/terraform/*.tf` declare. A name counts as missing when today's Terraform declares it and the project's does not. A file that uses one is left out, with whatever depends on it, and comes back under `steps`, after a step with the declarations it needs (`cli/src/lifecycle/terraform.ts`). A project with today's Terraform is not affected.

Nothing is written until every file has been computed. The results are staged in `.<name>.praxis-add-*` beside the project and swapped in file by file; the originals are kept until every rename has succeeded, and any failure restores them. `praxis.config.json` is updated in the same swap: only the fields the module changes are rewritten, `praxisVersion` keeps the version that wrote the foundation, and fields this version does not know are kept. Afterwards `add` runs the project's install command (skip it with `--no-install`) and lists new environment variables to copy into `.env`.

Modules: on frontend-only and Express projects, `deployment.*` and, for frontend starters, `ui.<template>`; on an Express backend also `auth.*`, every capability (`capability.<name>`, `pro.capability.<name>` or the bare name), `auth.social`, `auth.fine-grained` (with JWT auth), `infra.kubernetes` and `infra.terraform.<cloud>`; on Django and Gin every capability, `infra.kubernetes` and `infra.terraform.<cloud>` (the 1.x `pro.kubernetes` and `pro.terraform.<cloud>` still work), but no deployment targets or templates; on a full-stack Convex or Supabase project, `deployment.vercel`, `deployment.netlify` and `ui.<template>`; on a backend-only one, nothing. Capabilities cannot be added to a serverless project, so choose them at creation. `praxiflow add` with no argument lists what this project accepts. On Express the change goes into the version 4 record as at create time, so implied capabilities, the Compose and Kubernetes services, the architecture record and the agent files follow; `cli/tests/lifecycle/expressAdd.test.ts` covers it.

**Decision records (spec 10.6).** `docs/decisions/0001-architecture.md` records the architecture as it was generated and is never rewritten. When `add` changes `praxis.architecture.json` (a capability, an auth option, infrastructure; not a deployment target or a landing page template), it appends the next record, `docs/decisions/NNNN-add-<module>.md`: what was added, the capabilities gained and now present, the modules and the new environment variables, with the reasons left for you to write. It is fingerprinted like the other files Praxis writes; `doctor`, `diff` and `add` compose a project's decision records as the project has them.

### Feature generators: add resource, endpoint, job and migration

On every backend, `praxiflow add` also writes feature code in the project's layout. Every path comes from the record (`moduleRules.root`, `contracts`, `anchors`, the layer folders). This section details Express; Django and Gin take the same commands and flags in their own layout ([Django](django-architecture.md), [Gin](gin-architecture.md)), and Convex and Supabase have their own generators ([Serverless architecture](serverless-architecture.md#generators)). A frontend-only project has no generators, and no `explain` or `sync`. A generator writes the structure and a working starting point; the business rules are yours to write. [Agent foundation](agent-foundation.md#feature-generators) compares them.

| Command | Writes |
| --- | --- |
| `add resource <name> [--fields "title:string,price:int,ownerId:ref(users)"]` | `src/modules/<name>/` (`index.ts`, `routes.ts`, `service.ts`, `repository.ts`, `schemas.ts`, `errors.ts`, `<name>.test.ts`), `test/integration/<name>.test.ts`, the Prisma model (and the back-relation on a referenced model), `prisma/migrations/<timestamp>_create_<name>/migration.sql` from `prisma migrate diff`, the OpenAPI paths and schemas at the `openapi-paths` and `openapi-schemas` anchors, the router registration at `imports` and `routes` in `src/http/router.ts`, and the feature in the record, `AGENTS.md` and the other agent files. Routes: list with cursor pagination, create, get, PATCH and DELETE under `/api/v1/<name>`, with the error envelope. It runs `prisma generate` afterwards. |
| `add endpoint <module> <METHOD> <path>` | A handler in the module's `routes.ts` (above the resource routes, so `/orders/stats` is not taken for an id), a service function, request and response schemas, the OpenAPI operation (under an existing path item when the path exists) and `<operation>.test.ts`. |
| `add job <module> <name> [--schedule "0 3 * * *"]` | The task in the module's `jobs.ts`, its export from `index.ts`, the worker registration at `@praxis:jobs` in `src/jobs/worker.ts`, the scheduler entry at `@praxis:schedules` in `src/jobs/scheduler.ts` with `--schedule`, and a test. It needs the background-jobs capability (scheduled-jobs with `--schedule`) and refuses with the capability's name without it (add the capability first with `praxiflow add background-jobs`). |
| `add migration <name>` | An empty `prisma/migrations/<timestamp>_<name>/migration.sql` with a header. |

Field types: `string` (1 to 255 characters, trimmed), `text`, `int` (32-bit), `float`, `boolean`, `datetime` (ISO 8601 with an offset, stored as `timestamptz`), `uuid` and `ref(<resource>)` (the field ends in `Id`; the relation is named after the rest). A `?` after the type makes the field optional and nullable. A reference to a missing row is a 422 `reference_not_found`; deleting a row other rows reference is a 409 `<name>_in_use`.

Rules shared by the four:

- **Nothing is overwritten.** A second run (the module, model, table, path, operation, job or migration name exists) refuses with exit code 4 and writes nothing. A missing or repeated anchor also exits 4. Files are computed in memory, then written beside their targets and renamed into place, restoring the originals if a rename fails.
- **Deterministic.** The same inputs on the same project write the same bytes. Migration folders are numbered from midnight UTC of the day (or `SOURCE_DATE_EPOCH`), or one second after the newest migration when that is later, so they sort in the order they were generated.
- **Agent files.** `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md` and the folder notes are rendered again with the foundation's renderers only while they are exactly what the renderers made of the old record; an edited one is left alone with a note.
- **`--dry-run` and `--json`.** `--dry-run` lists the changes and writes nothing (it does not run `prisma migrate diff`). `--json` prints one document per run; its schema is `praxiflow schema --output add-resource` (and `add-endpoint`, `add-job`, `add-migration`). Exit codes: 2 usage (also a project without a record, another backend, or a missing capability), 3 Prisma not installed (`npm install` first), 4 conflict, 5 written but `prisma generate` failed (on Django: written, but formatting or the schema step failed, for example before `pdm install`).
- **The modules they extend.** `add endpoint` and `add job` wire into the anchors a generated module has (`@praxis:imports`, `@praxis:endpoints`, `@praxis:service`, `@praxis:schemas`, `@praxis:exports`); a module written by hand, such as `src/modules/auth`, is refused with the anchors it lacks.
- **Test-only routes** in the template's own tests live under `/api/v1/_test/`. Generated paths never contain an underscore, so they cannot collide.

`cli/tests/generators/` covers the generators with a stub Prisma CLI; `PRAXIS_GENERATORS_E2E=1 npx vitest run tests/generators/acceptance.test.ts` (from `cli/`, needs Docker and the network) installs a generated project and runs its own lint, type check, tests against PostgreSQL, dependency-cruiser and the OpenAPI contract test after `add resource users` and `add resource orders`, and again after ten more runs.

### praxiflow doctor

```bash
praxiflow doctor                     # in the project
praxiflow doctor path/to/project --json
praxiflow doctor --strict            # warnings fail too
praxiflow doctor --ignore "src/app/page.tsx"   # a file removed on purpose
praxiflow doctor --fix               # known fixes, files newer templates write; record fingerprints
praxiflow doctor --fix --force       # also change files you edited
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
| Files changed since Praxis wrote them (`files-edited`, with fingerprints) | note |
| Foundation files the `exclude` list covers (`files-excluded`) | note; nothing else is checked in them |
| Files today's templates write differently (`upgrade-available`, with fingerprints) | note |
| No `praxis.fingerprints.json` (`fingerprints-missing`) | note; one that does not match the record is a warning |
| Fingerprints stored as bare hex, the format before 2.0 (`fingerprints-format`) | note; `--fix` rewrites them as `sha256:<hex>` |

#### Files the project does without: `exclude`

A project that keeps its own CI, or deleted the Kubernetes files, lists them once in `praxis.config.json`:

```json
{
  "exclude": [".github/workflows/ci.yml", "k8s/"]
}
```

The patterns follow gitignore, from the project root. `doctor` (so `verify` too), `diff` and `upgrade` leave the files they cover alone: they are not reported missing or changed, and never written. `doctor --fix`, `sync` (with `--force` as well) and `add` do not write them either; `add` notes each one it left out. `doctor` always says how many files the list covers (`files-excluded`, a note). No pattern may cover `praxis.config.json`, `praxis.architecture.json` or `praxis.fingerprints.json`. `--ignore` does the same for one run of `doctor`. Praxis writes no `exclude` list when it creates a project.

#### Fingerprints: exact checks with any Praxis version

Generation writes `praxis.fingerprints.json`: the SHA-256 of every file as Praxis wrote it, each as `"sha256:<hex>"` so that secret scanners with their default rules (the generic API-key rule of gitleaks) do not read a digest next to a path such as `src/http/middleware/auth.ts` as an API key (all files but `praxis.config.json` and itself, keys sorted, so the same configuration and version give the same bytes). `praxis.config.json` records the file's own digest in `fingerprints` (`"sha256:<hex>"`), so a fingerprint file edited by hand, or left from another version of the record after a merge, is not trusted. `add` keeps it up to date: a file that takes the new foundation gets its fingerprint; a file Praxis wrote that receives the module's wiring at its anchors gets the fingerprint of the result; a file you edited keeps differing from its own.

With valid fingerprints, `doctor` compares three things per file: your copy, its fingerprint and today's foundation. That separates:

- **your edits:** your copy differs from its fingerprint (or you added or deleted it). Listed in one `files-edited` note; `praxiflow diff` shows them.
- **template changes:** today's foundation differs from the fingerprint, so the running Praxis would write the file differently and an upgrade is available. Listed in one `upgrade-available` note. A check that fails only because of them (an anchor or a dependency today's template added to a file you never touched) is not drift; it moves into that note's `details`.
- **real problems:** a missing module file you deleted, a removed or duplicated anchor, missing wiring or dependencies in a file the templates did not change, and known defects. These keep their severity, whatever version runs `doctor`.

A file both you and the templates changed is the one case the fingerprints cannot settle: a check failing there is folded into a `foundation-changed` warning with the exact `npx praxiflow@<praxisVersion> doctor` command. Files a framework rewrites are honoured throughout.

Without fingerprints (projects from Praxis 1.4.5 before this change, and every earlier release), `doctor` compares with today's templates as before. When another (or an unrecorded) version wrote the project, the per-file comparisons cannot tell template changes from changes to the project, so they are folded into one `foundation-changed` warning whose `details` (in `--json`) list them, and the `version-older` note names `npx praxiflow@<praxisVersion> doctor` for the exact check. Missing modules, duplicated anchors and known defects still fail. `doctor --fix` records fingerprints, after which every later check is exact.

#### doctor --fix: known fixes and the migration path

`doctor` first asks whether Praxis wrote the project at all. Without valid fingerprints, a project none of whose files name Praxis or match a template, or one whose configuration is in today's form while it has less than half of the server's files, gets the error `not-adopted`: a `praxis.config.json` alone does not make a Praxis project, and `--fix` changes nothing in it. [`praxiflow adopt`](cli-commands.md#praxiflow-adopt) is how an existing Express backend becomes one; what it hands over has valid fingerprints, so it is not reported. A server from an early 1.x release with fewer than half of today's files gets the warning `layout-older`: `--fix` repairs its known defects and adds none of today's files.

Without `--fix`, `doctor` writes nothing and ends with what `--fix` would change (`fixes` in `--json`, each `planned` or `skipped` with the reason). With `--fix` it:

1. applies the `repair` steps of every known defect the project still has, each defect whole or not at all (half a fix, such as deleting `prisma.config.ts` while the schema still has no `url`, can leave a project worse off);
2. creates the files today's templates write that the project never had, because its templates are newer than the project: for example `openapi/openapi.yaml` and `test/openapi.test.ts` (or `.js`) in an older Express backend, without which `doctor` reports them missing and `add` of a module that adds a route stops. Each is written as today's foundation has it, and never over an existing file. The dependencies its module declares and the project lacks (`yaml` for the OpenAPI test) are added to `package.json` without changing any entry there; run the install afterwards to update the lockfile. With fingerprints, such a file is one Praxis never recorded for the project, so a file you deleted stays a `file-missing` error and is not brought back. Without fingerprints, every foundation file the project lacks counts, when another version wrote it; pass `--ignore` for files removed on purpose;
3. records fingerprints when the project has none, or has ones that do not match its record;
4. writes `praxis.config.json` with the new provenance: `fingerprints`, and for a record from an older schema (`schemaVersion` 1 or 2, no `modules`, run-time flags saved), today's form with the same choices. `praxisVersion` stays what it was, or absent, so known defects stay checked for the version that wrote the project;

and then reports on the project as it is after the fix. Files are swapped in the way `add` does it: staged beside the project, originals kept until every rename has succeeded.

A repair step changes a file only when the file is as Praxis wrote it: its fingerprint when the project has one, otherwise one of the SHA-256 values the changelog lists for the affected versions (for F1, `prisma.config.ts` and `prisma/schema.prisma` exactly as Praxis 1.4.3 and 1.4.4 wrote them, with and without self-hosted auth). Anything else is left alone and reported; `--force` applies the step to an edited file too, where a patch still needs its text exactly once. A `json-set` step only adds a missing key (F1's `"postinstall": "prisma generate"`), so it never overwrites anything; a key the project set to another value needs `--force`. Django's `config/settings/base.py` differs from project to project (the project name is written into it, and each capability patches it), so F2 in a project without fingerprints is only fixed with `--force`; the planned patch removes the `"CONN_MAX_AGE": 60,` line and nothing else.

For a project without fingerprints, the new fingerprints are exact when the running version wrote the project. Otherwise a file that matches today's foundation gets its fingerprint, a file that differs is recorded as `null` (of unknown origin: Praxis never treats it as unedited, and checks on it stay in `foundation-changed`), and a foundation file the project does not have is left out, so it shows as a template change rather than a deletion.

The module changelog, [`cli/module-changelog.json`](../cli/module-changelog.json), is keyed by module. An entry applies when the project uses the module, its `praxisVersion` is missing or at most `affectedThrough`, and every `detect` pattern matches the named file; a project in the version range whose file no longer matches (fixed by hand) is not flagged. Among others, it records F1 (the Prisma config that breaks `prisma generate`, `database.postgres` and `database.mongo`) and F2 (`CONN_MAX_AGE` with psycopg pooling, `pro.django`) for projects written by Praxis 1.4.4 and earlier, and `gitleaks-node20` (`pro.django`, `pro.gin`: the CI pins gitleaks-action v2.3.9, a Node 20 action GitHub removed from its runners on 16 September 2026; the repair replaces the pin with v3.0.0) for projects written by 1.4.6 and earlier; other entries cover later CI, image, capability, `auth.clerk` and `server.express` fixes. A project "uses" a module when today's composition has it, when its 2.0 module IDs name it, or when the version that wrote it did (the record's `modules`, or a 1.x record's `backend` choices), so a 1.x Express project's F1 is still found although 2.0 composes `server.express`. Each entry's `repair` lists the steps `doctor --fix` takes: `delete` a file, `patch` it (`find` exactly once, `replace`), or `json-set` a `key` to a `value`; `sha256` lists the file as the affected versions wrote it. When a template fix leaves already-generated projects broken, add an entry there with its repair, and take the hashes from the published releases' own output.

Every generated `.github/workflows/ci.yml` has a `Praxis doctor` step. It runs `npx --yes praxiflow@<the version that wrote the project> doctor`: Backend workflows have the version written in (the composer fills `{{praxisVersion}}`); a frontend's `ci.yml`, including the workspace one of a server full-stack project, reads `praxisVersion` from `praxis.config.json`. Either way CI checks with the exact version that wrote the project, including after `add`. Until that version is on the npm registry (`npm view praxiflow@<version> version` finds nothing, as for 1.4.5 before it is published), the step prints a GitHub `::notice` and passes instead of failing. A frontend-only project's `AGENTS.md` says the same. Versions before 1.4.5 have no `doctor` command and never wrote this step.

### praxiflow diff

```bash
praxiflow diff                       # unified diffs, foundation first
praxiflow diff --stat                # names and line counts
praxiflow diff --json --exit-code
```

`diff` regenerates `praxis.config.json` into a temporary folder and compares it with the project. Generation is deterministic, so with the Praxis version that wrote the project every difference is a change made since day one. With another version and valid fingerprints, `diff` still lists only the project's own changes: a file that is as Praxis wrote it but that today's templates write differently is not a change but an upgrade, listed apart under `upgrades` with a patch from the project's file to today's template. A changed file the templates also changed is marked `templateChanged`, because its patch is against today's template. Without fingerprints, `diff` says the foundation comes from another version and names `npx praxiflow@<praxisVersion> diff` for an exact baseline, or `doctor --fix` to record fingerprints. `praxis.fingerprints.json` and the `fingerprints` digest in `praxis.config.json` are provenance and are not reported. Files the project's `.gitignore` skips (dependencies, builds) are left out unless the foundation has them, lockfiles are listed by name, files that hold secrets (`.env`, `.env.local`) are listed without their contents, and what a framework rewrites by itself is not reported (see [Files a framework rewrites](#files-a-framework-rewrites)).

### MCP tools

`praxiflow mcp` exposes the same commands to agents as the tools `add_module` (`project`, `module`, optional `cloud`, `dryRun`, and `install`, which defaults to false), `doctor` (`project`, `strict`, `ignore`, `architecture`; read-only, and its `fixes` list what a fix would change), `doctor_fix` (`project`, `force`, `strict`, `ignore`, `architecture`: `doctor --fix`), `diff` (`project`, `stat`), and `status` (`project`), `explain` (`project`, `path`) and `sync` (`project`, `dryRun`, `force`), whose inputs and outputs `cli/tests/mcp/parity.test.ts` holds equal to the commands' (see [CLI commands](cli-commands.md#mcp-tools)). `project` is the generated project's folder, or any folder inside it, relative to the server's working directory. Each returns the same JSON as the command's `--json`; `diff` adds `changed`, and `add_module` adds `nextSteps`. A failing doctor check is a result with `ok: false`, not a tool error. Tool errors carry `error.code`: `project_not_found`, `usage` (unknown module, or one `add` refuses for this project), `add_conflict` (with `problems`; nothing was written) or `install_failed`, and for `sync` and `explain` also `no_architecture_record` and `invalid_architecture_record`. `cli/tests/mcp/server.test.ts` drives them through a scripted JSON-RPC client. The feature generators are the tools `add_resource` (`project`, `name`, `fields`, `dryRun`), `add_endpoint` (`project`, `module`, `method`, `path`, `dryRun`), `add_job` (`project`, `module`, `name`, `schedule`, `dryRun`) and `add_migration` (`project`, `name`, `dryRun`); each returns the command's `--json` document, and a refusal is a tool error with that document (`error.code` `usage`, `project_not_found`, `not_available`, `capability_missing`, `missing_tools`, `conflict`, `missing_anchor` or `setup_failed`). `cli/tests/mcp/generators.test.ts` checks that the tools and the CLI return the same.

The server also has `verify`, `upgrade`, the Convex and Supabase generators (`add_function`, `add_internal`, `add_rpc`) and the planning and creation tools (`list_options`, `propose_config`, `validate_config`, `dry_run`, `create_project`); see [CLI commands](cli-commands.md#mcp-tools).

### praxiflow client

```bash
praxiflow client openapi/openapi.yaml --out ../web/src/api
```

`client` writes `index.ts` with a type per `components.schemas` entry, an argument type per operation, and `createClient({ baseUrl, headers?, fetch? })` whose methods return typed promises and throw `ApiError` (with `status` and the parsed `body`) outside 2xx. It prints the `createClient` call with the description's first server URL. It reads only the local file: remote `$ref`s are refused, so it never touches the network. YAML anchors, aliases and tags are refused too; convert such a file to JSON. It will not overwrite an `index.ts` it did not generate unless `--force` is given.

This is how a Praxis frontend and a Praxis server backend share a contract. Express, Django and Gin all ship `openapi/openapi.yaml` describing every route the API serves, and the generated READMEs give the command. For a separate backend project, run it from the folder that holds both projects:

```bash
npx praxiflow client <backend>/openapi/openapi.yaml --out frontend/src/api
```

In a full-stack workspace, run it from the workspace root (or `npm run api:client`); the client goes beside the frontend's own API helper (`frontend/lib/api-client` for Next.js):

```bash
npx praxiflow client backend/openapi/openapi.yaml --out frontend/src/api
```

- **Express:** the file is written by hand. Every module that adds a route (`auth.self-hosted` for JWT, `auth.clerk`, `auth.supabase`, and the `social-auth`, `fine-grained-auth`, `realtime` and `prometheus` capabilities) also patches its operation in at the same three `# @praxis:openapi-*` anchors as Go; every path is under `/api/v1`. The generated `test/contract/openapi.test.ts` builds the app with test doubles (nothing listens or connects), walks Express's router stack and fails when its routes and the file's paths disagree; it runs in `npm test` and CI. A full-stack workspace runs the client command as `npm run api:client`. See [Express architecture](express-architecture.md#request-lifecycle).

- **Go:** the file is written by hand. Every capability that adds a route (`jwt-auth`, `fine-grained-auth`, `social-auth`, `realtime`, `prometheus`) also patches its operation in at the `# @praxis:openapi-paths`, `# @praxis:openapi-schemas` and `# @praxis:openapi-components` anchors, so `praxiflow add` keeps it in step. The generated `cmd/api/openapi_test.go` (`TestOpenAPIDescribesEveryRoute`) compares gin's route table with the file's paths and fails when they disagree, and `praxiflow doctor --architecture` reads the routes from `cmd/api/routes.go` and each module's `Register`.
- **Django:** drf-spectacular generates the file from the views; the health views carry explicit `@extend_schema` annotations, so it reports no warnings. `pdm run schema` rewrites it (`python manage.py openapi`, which runs `spectacular --validate --fail-on-warn`), and CI runs `pdm run schema-check`, which fails when the committed file is stale or drf-spectacular warns. The generated file matches what drf-spectacular writes for the composed capabilities (`jwt-auth` patches in its token endpoints).

Authoritative code: [`cli/src/lifecycle`](../cli/src/lifecycle) and `planProject` / `applyContributions` in [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts). Tests: [`cli/tests/lifecycle`](../cli/tests/lifecycle).
