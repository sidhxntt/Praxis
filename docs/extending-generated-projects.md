# Extending generated projects

Generated repositories are owned by their users. Extend them using their framework's native patterns while preserving the lifecycle and infrastructure contracts recorded in `praxis.config.json`.

## First inspection

1. Read `praxis.config.json`.
2. Resolve its [agent context](template-agent-guide.md).
3. Identify runtime entry points and selected integrations.
4. Read health/readiness/shutdown behavior.
5. Inspect Compose/Kubernetes/Terraform only if present.
6. Run the generated repository's tests before changing behavior.

## Adding a module and checking for drift

Add a database, auth provider, cache, deployment target or Pro capability with `praxiflow add <module>` instead of wiring it by hand: it applies the module's manifest at the `@praxis:` anchors, with the same validation as create, and updates `praxis.config.json`. Keep the anchors; `add` needs each exactly once. `praxiflow doctor` reports missing module files, removed anchors and config-versus-code drift, and `praxiflow diff` shows what changed relative to the foundation. Details are under [After day one](#after-day-one-add-doctor-diff-and-client).

## Standard Express

Keep routes thin, add services for reusable policy, isolate external integrations behind small modules, and register initialization/cleanup with the existing lifecycle. Do not connect clients during module import if failure cannot be rolled back.

## Django/DRF

Create bounded applications or focused core modules. Keep settings environment-specific, views transport-oriented, permission/domain policy explicit, and schema changes in migrations. Add Celery tasks only when the worker/broker topology exists.

## Go/Gin

Keep handlers transport-oriented, services policy-oriented, and persistence behind narrow typed interfaces. Wire implementations explicitly in command entry points, close every constructed dependency, and update sqlc queries/migrations together.

## Infrastructure

- Compose is local topology; do not treat it as cloud provisioning.
- Kubernetes owns workloads and rollout behavior; keep probes aligned with application semantics.
- Terraform owns cloud resources/state; do not place application migration or secret values in Terraform source.
- Changes crossing application and infrastructure layers require tests/evidence in every affected layer.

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

To run it in CI, add a step after checkout: `npx praxiflow@<version> doctor`.

### praxiflow diff

```bash
praxiflow diff                       # unified diffs, foundation first
praxiflow diff --stat                # names and line counts
praxiflow diff --json --exit-code
```

`diff` regenerates `praxis.config.json` into a temporary folder and compares it with the project. Generation is deterministic, so with the Praxis version that wrote the project every difference is a change made since day one; with another version, `diff` says so and names `npx praxiflow@<praxisVersion> diff` for an exact baseline. Files the project's `.gitignore` skips (dependencies, builds) are left out unless the foundation has them, lockfiles are listed by name, and files that hold secrets (`.env`, `.env.local`) are listed without their contents.

### praxiflow client

```bash
praxiflow client openapi/openapi.yaml --out ../web/src/api
```

`client` writes `index.ts` with a type per `components.schemas` entry, an argument type per operation, and `createClient({ baseUrl, headers?, fetch? })` whose methods return typed promises and throw `ApiError` (with `status` and the parsed `body`) outside 2xx. It reads only the local file: remote `$ref`s are refused, so it never touches the network. YAML anchors, aliases and tags are refused too; convert such a file to JSON. It will not overwrite an `index.ts` it did not generate unless `--force` is given.

This is how a Flow frontend and a Praxis Pro Go service share a contract: the Go output ships `openapi/openapi.yaml`, and a Django service can export one with `python manage.py spectacular --file openapi.yaml`.

Authoritative code: [`cli/src/lifecycle`](../cli/src/lifecycle) and `planProject` / `applyContributions` in [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts). Tests: [`cli/tests/lifecycle`](../cli/tests/lifecycle).
