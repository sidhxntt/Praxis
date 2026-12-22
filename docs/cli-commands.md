# CLI commands

`praxiflow` is the control surface for people and coding agents: it creates projects, and inside a generated project it checks, explains and maintains the architecture. This page lists every command (spec 11.1 of the 2.0 design), the exit codes scripts branch on, and the commands that keep a project's agent files current: `verify`, `sync`, `explain`, `status` and `completion`.

Every command takes `--help`. Every command that changes a project takes `--dry-run`, and every command with a result takes `--json`, which prints exactly one JSON document, a failure included.

## Commands

| Command | Purpose |
| --- | --- |
| `praxiflow` (outside a project) | The builder: one question at a time, then the plan, then the project |
| `praxiflow` (inside a project) | The [status view](#praxiflow-status): architecture, drift, stale agent files, what can be added, an available upgrade, and the command to run next |
| `praxiflow create <name> [flags]` | Create without questions (the bare `praxiflow <name> --…` form works too) |
| `praxiflow add <module>` | Add infrastructure (a module or capability) to the project; alone, list what can be added. See [After day one](extending-generated-projects.md#after-day-one-add-doctor-diff-and-client) |
| `praxiflow add resource\|endpoint\|job\|migration …` | Write feature code on Express, Django and Gin: a feature module, one route, a background job, an empty migration. See [Feature generators](agent-foundation.md#feature-generators) |
| `praxiflow add resource\|function\|internal\|job\|migration …` | Convex: a feature, a function, an internal function, a job, a migration |
| `praxiflow add resource\|function\|rpc\|job\|migration …` | Supabase: a table with RLS, an Edge Function, a security definer RPC, a `pg_cron` job, a migration |
| `praxiflow verify [--fast] [--json]` | [Check the project](#praxiflow-verify): static checks, tests and runtime |
| `praxiflow doctor [--fix] [--json]` | Drift from `praxis.config.json`, known defects, and [stale agent files](#stale-agent-files) |
| `praxiflow diff` | What changed relative to a freshly composed foundation |
| `praxiflow upgrade [--out <dir>]` | Move to a newer Praxis foundation; on a 1.x project, generate the 2.0 project into a new folder ([Migration from 1.x](migration-from-1x.md)) |
| `praxiflow sync [--dry-run] [--force] [--json]` | [Regenerate the agent files](#praxiflow-sync) from `praxis.architecture.json` and the code |
| `praxiflow explain <path> [--json]` | [Explain a path](#praxiflow-explain): layer, rules, imports, generator and docs |
| `praxiflow status [--json]` | The status view, also as JSON |
| `praxiflow client <openapi> --out <dir>` | A typed TypeScript client from an OpenAPI file |
| `praxiflow options`, `propose`, `schema`, `mcp` | Explore the questions, propose a configuration, print a JSON Schema, run the MCP server |
| `praxiflow completion <bash\|zsh\|fish>` | [Shell completion](#praxiflow-completion) |

The feature generators work on all five backends. A generator a project cannot run (for example `add job` without background-jobs, or `add endpoint` on a serverless platform) exits 2 with the command to use instead; the record's `generators` lists the ones a project has.

## Exit codes

Scripts and agents branch on these; they are part of the public contract (`cli/src/cli/exitCodes.ts`).

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | The command ran and found problems: `verify` or `doctor` findings, failing tests, an invalid `praxis.architecture.json` |
| 2 | Usage error: an unknown command, option or value; a missing required flag without a terminal; a project command run outside a project (`No praxis.config.json found`); `sync` or `explain` in a project without `praxis.architecture.json`; `explain` with a path outside the project |
| 3 | Environment error: a tool the command needs (`docker`, `pdm`, `go`, `deno`, `supabase`) is missing; nothing was written |
| 4 | Composition error: a conflict or a missing anchor, including a `praxiflow add` conflict, or a destination that already exists; nothing was written |
| 5 | A step after generation failed (install, `git init`), including the install after `praxiflow add`: the project (or the added module) is kept and the finishing command is printed |
| 130 | Interrupted (Ctrl-C); staging was removed. SIGTERM exits 143 and SIGHUP 129, as shells expect |

Before 2.0, a `praxiflow add` conflict and a failed install after `add` exited 1, and a project command outside a project exited 1. They are now 4, 5 and 2.

With `--json`, a failure is printed as `{ "ok": false, "error": { "code", "message" } }` on stdout. `sync`, `explain` and `status` use the codes `project_not_found`, `no_architecture_record`, `invalid_architecture_record` and `usage`; the MCP tools return the same documents.

## praxiflow verify

One command an agent runs after every change, with one machine-readable result.

```bash
praxiflow verify                # everything, as CI runs it
praxiflow verify --fast         # static checks and tests only
praxiflow verify --fast --json  # one JSON document for an agent
```

1. **Static:** dependencies, the architecture record, format, lint, type check, the architecture check, the OpenAPI contract and `praxiflow doctor`.
2. **Tests:** unit, then integration against real services.
3. **Runtime** (left out by `--fast`): `docker compose up --wait` in its own Compose project (`praxis-verify-<name>`), migrations and seed data when the record names them, the health endpoints, then `down --volumes`, whatever happened.

Each check's command comes from `praxis.architecture.json` (`commands.<purpose>`), then a `package.json` script, then the stack's CI default. The runtime phase runs only when every static and test step passed. Required tools are checked before any step runs (exit 3).

`--json` prints exactly `{ "ok", "steps": [{ "id", "ok", "durationMs", "findings": [{ "file", "line", "rule", "message", "fix" }] }] }`; `praxiflow schema --output verify` prints its schema (also `cli/schema/verify.schema.json`). A finding in a step that passed is a note and does not change the exit code.

## praxiflow sync

`praxis.architecture.json` is the source of the agent files. `sync` makes them match it and the code:

1. It reads the record and sets its `features` to the feature folders the code has (`src/modules/<feature>` on Express, `modules/<feature>` on Django, `internal/modules/<feature>` on Gin, the feature folders under `convex/` and the functions under `supabase/functions/`; a name starts with a lowercase letter and has only lowercase letters, digits and underscores, other folders are listed under `ignored`). The rest of the record, your edits included, is kept.
2. It writes `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes (on Express `src/modules/README.md`, `src/platform/README.md`, `src/http/README.md`; the equivalents on each stack) and the enforcement config (`.dependency-cruiser.cjs`, the `[tool.importlinter]` section of `pyproject.toml`, `.go-arch-lint.yml`, Convex's `eslint.architecture.mjs`) from the record.

```bash
praxiflow sync --dry-run     # list what would change
praxiflow sync               # write it
praxiflow sync --force       # also rewrite agent files you edited
praxiflow sync --json        # the report as JSON (praxiflow schema --output sync)
```

It is safe to run at any time. A file you edited (or deleted) since Praxis wrote it is left alone, with action `skip`, unless `--force`: the fingerprints in `praxis.fingerprints.json` tell the two apart, and without them a file counts as Praxis's while it equals what the record gave before the sync. Files it writes get new fingerprints (and `praxis.config.json` the new digest), so `doctor` and `diff` stay exact. Running it twice changes nothing the second time, and the determinism check (`cli/scripts/runtime/determinism.mjs`) syncs every Express configuration in both of its runs.

Changing the architecture itself means editing `praxis.architecture.json` (a layer's paths, a command), running `sync`, and adding a decision record in `docs/decisions/`. Decision records are history: `sync` never rewrites them.

Every backend Praxis 2.0 writes has an architecture record. In a frontend-only project, or one written by Praxis 1.x, `sync` exits 2 with `no_architecture_record`.

### Stale agent files

`praxiflow doctor` runs the same plan as `sync --dry-run`:

- an agent file `sync` would write (the record's features no longer match the folders, or `AGENTS.md` lists an old feature) is an **error**, `agent-files-stale`, with the files in `details`. `doctor` exits 1, so the generated CI, which runs `doctor`, fails until `praxiflow sync` runs;
- an agent file edited by hand that differs from what `sync` writes is an **info** note, `agent-files-edited`: `sync` leaves it, and CI passes;
- an invalid record is an error, `architecture-record-invalid`, with the problems.

Template changes of these files are reported here, not again as `upgrade-available`.

## praxiflow explain

```bash
praxiflow explain src/modules/users/repository.ts
praxiflow explain src/platform --json
```

For a file or folder (it need not exist yet, so it also answers "where would this go?"): the layer, its description, the feature it is in and whether the file is the feature's public entry, the rules (what the layer may import, the environment rule, the public-entry and call-order rules, where data access belongs, the anchors to keep), `mayImport`, `importedBy`, the generator to use for new code there, and the docs to read, most specific first.

```text
src/modules/users/repository.ts (does not exist yet)
  Layer        modules
  Feature      users (src/modules/users/), internal (public entry: index.ts)
  May import   modules, config, platform, http, modules:public
  Imported by  modules (its own feature only), root, tests
  Generator    npx praxiflow@<version> add resource <name> [--fields "…"]

Rules:
  - Only users's index.ts may be imported by other features; this file is
    internal to users.
  - Data access (src/platform/database.ts, src/generated/**, @prisma/client)
    belongs here.
  …
```

A relative path is taken from the current folder, and the project is the one that contains the path (or `--project <dir>`). A path outside the project exits 2. `--json` prints `{ ok, schemaVersion, project, exists, path, layer, feature, rules, mayImport, importedBy, generator, generators, docs }` (`praxiflow schema --output explain`).

## praxiflow status

`praxiflow` alone inside a project, or `praxiflow status`, prints one screen:

```text
api  . · Praxis 2.0.0

Architecture
  Backend       TypeScript + Express (server)
  Layers        root, config, platform, http, modules, jobs, db, tests
  Features      orders
  Capabilities  jwt-auth

Health
  ✓ doctor: no drift
  ✗ agent files: 2 stale: praxis.architecture.json, AGENTS.md
  ✓ version: up to date (2.0.0)

Can be added
  Modules       cache.redis, deployment.railway, deployment.render,
                deployment.docker
  Feature code  praxiflow add resource <name>
                praxiflow add endpoint <module> <METHOD> <path>
                praxiflow add migration <name>

Next
  praxiflow sync
  2 agent files no longer match praxis.architecture.json and the code.
```

- **Architecture** comes from `praxis.architecture.json` when the project has one, else from `praxis.config.json`.
- **Health:** doctor's errors and warnings (the first three, then a count), the stale agent files, and the version: an upgrade is available when the running Praxis is newer than the one that wrote the project (`praxiflow diff` lists what its templates write differently); a project written by a newer Praxis names `npx praxiflow@<that version>`.
- **Next** is the most urgent of: the writer's version, `doctor --fix` or `doctor`, `sync`, `diff`, and otherwise `verify`.

The output is calm: colour only for meaning (green, yellow, red), no colour with `NO_COLOR`, `TERM=dumb` or when stdout is not a terminal, and no animation. Its rendered output is snapshot-tested in both modes (`cli/tests/lifecycle/status.test.ts`). `status` reads only and exits 0 whatever it finds; `doctor` is the check that fails. Outside a project, bare `praxiflow` starts the builder as before, and `praxiflow status` exits 2. `--json` prints the same facts (`praxiflow schema --output status`), with `ok` true when doctor found no error and no agent file is stale.

## praxiflow completion

```bash
source <(praxiflow completion bash)                 # bash, this shell
source <(praxiflow completion zsh)                  # zsh, after compinit
praxiflow completion fish | source                  # fish
praxiflow completion zsh > "${fpath[1]}/_praxiflow" # zsh, every shell
```

The scripts complete commands, options and their values (answer values, clouds, schema outputs, shells) and file or folder arguments. They are generated from the same definitions the parsers use, so a new command or flag is completed without changes to `cli/src/cli/completion.ts`.

## MCP tools

`praxiflow mcp` serves the same operations to agents. Every command that reads or changes a project has a tool with the same inputs and the same JSON output, and `cli/tests/mcp/parity.test.ts` asserts it:

| Command | MCP tool | Inputs |
| --- | --- | --- |
| `add <module>` | `add_module` | `project`, `module`, `cloud`, `dryRun`, `install` |
| `doctor`, `doctor --fix` | `doctor`, `doctor_fix` | `project`, `strict`, `ignore`, `force` |
| `diff` | `diff` | `project`, `stat` |
| `sync` | `sync` | `project`, `dryRun`, `force` |
| `explain <path>` | `explain` | `project`, `path` (relative to `project`) |
| `status` | `status` | `project` |
| `verify` | `verify` | `project`, `fast` |
| `add resource <name>` | `add_resource` | `project`, `name`, `fields`, `dryRun` |
| `add endpoint <module> <METHOD> <path>` | `add_endpoint` | `project`, `module`, `method`, `path`, `dryRun` |
| `add job …` | `add_job` | `project`, `module` (left out on Supabase), `name`, `schedule`, `function` (Supabase), `dryRun` |
| `add migration <name>` | `add_migration` | `project`, `name`, `dryRun` |
| `add function …` | `add_function` | `project`, `feature` (Convex), `name`, `auth`, `kind`, `dryRun` |
| `add internal <feature> <name>` | `add_internal` | `project`, `feature`, `name`, `dryRun` |
| `add rpc <name>` | `add_rpc` | `project`, `name`, `role`, `dryRun` |

Before a project exists, `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` serve the builder. The parity test also covers `upgrade`. `client` reads an OpenAPI file rather than a project and has no tool.
