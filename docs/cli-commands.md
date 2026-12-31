# CLI commands

`praxiflow` is the control surface for people and coding agents: it creates projects, and inside a generated project it checks, explains and maintains the architecture. This page lists every command, the exit codes scripts branch on, and the commands that keep a project's agent files current: `verify`, `sync`, `explain`, `status` and `completion`.

Every command takes `--help`. Every command that changes a project takes `--dry-run` (for `doctor --fix`, plain `doctor` lists what it would change), and every command with a result except `client` and `view` takes `--json`, which prints exactly one JSON document, a failure included.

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
| `praxiflow doctor [--fix] [--json]` | [Drift from `praxis.config.json`](extending-generated-projects.md#praxiflow-doctor), known defects, and [stale agent files](#stale-agent-files) |
| `praxiflow diff` | [What changed](extending-generated-projects.md#praxiflow-diff) relative to a freshly composed foundation |
| `praxiflow upgrade [--dry-run] [--out <dir>] [--json]` | [Move the project onto this version's foundation](#praxiflow-upgrade): applies fingerprint-exact changes, lists the rest; on a 1.x project, generates the 2.0 project into a new folder ([Migration from 1.x](migration-from-1x.md)) |
| `praxiflow sync [--dry-run] [--force] [--json]` | [Regenerate the agent files](#praxiflow-sync) from `praxis.architecture.json` and the code |
| `praxiflow explain <path> [--json]` | [Explain a path](#praxiflow-explain): layer, rules, imports, generator and docs |
| `praxiflow status [--json]` | The status view, also as JSON |
| `praxiflow view [--port <port>] [--no-open]` | [A read-only dashboard in the browser](#praxiflow-view): features, architecture, API, environment, health, verify runs, trends, files, commits and your other projects. For people; agents use the JSON commands |
| `praxiflow templates [--framework <framework>] [--out <dir>]` | [The landing-page templates in a local gallery](#praxiflow-templates): waits for a pick; works outside a project |
| `praxiflow feature <name> [--framework <framework>] [--stack <stack>] [--project <dir>] [--out <dir>]` | [One feature for a project Praxis did not generate](#praxiflow-feature): `seo`, `design`, or a backend capability as reference code |
| `praxiflow adopt [--check \| --next] [--config <file>] [--project <dir>] [--json]` | [Bring an existing backend onto the Praxis architecture](#praxiflow-adopt), in place |
| `praxiflow client <openapi> --out <dir>` | [A typed TypeScript client](extending-generated-projects.md#praxiflow-client) from an OpenAPI file |
| `praxiflow options`, `propose`, `schema`, `mcp` | [Explore the questions](#praxiflow-options), [propose a configuration](#praxiflow-propose), [print a JSON Schema](#praxiflow-schema), [run the MCP server](#praxiflow-mcp) |
| `praxiflow completion <bash\|zsh\|fish>` | [Shell completion](#praxiflow-completion) |

### Terminal output

A person at a terminal gets a styled view; everyone else gets plain text. The styling is off, with no ANSI codes and no animation, when stdout is not a terminal, `CI` is set (other than `false` or `0`), `NO_COLOR` is set, `TERM=dumb`, `FORCE_COLOR=0`, with `--json`, and in `praxiflow mcp`. The colour tokens and result marks live in one place, `cli/src/ui/theme.ts`, and meaning never rests on colour alone: every coloured mark is also a symbol (✓, ✗, !, ·) or a word (`ERROR`, `WARN`, `OK`, `FAILED`).

- **Banner.** The builder and `praxiflow --help` open with the PRAXIS wordmark in the brand gradient (truecolor, 256 or 16 colours, as the terminal supports), the version, the tagline and one tip. The builder reveals it line by line in about 200 ms; any key skips the rest and goes to the first question. The wordmark is a committed string (`cli/src/ui/banner.ts`), not rendered at run time. Where styling is off, the builder prints its one plain line and `--help` prints the listing alone.
- **Builder.** Above each question, a step rail: `Step 4 of 16 · Language and framework · next: Authentication`, counted over the questions the run will ask if each open one keeps its starting answer. Every choice has a one-line hint, and the plan is shown before anything is written.
- **Creating.** Each step (generating, installing, `git init`) is one spinner line with its time, showing the latest line of the tool's output, and becomes a finished line with its duration.
- **Finish card.** After a project is created at a terminal: a summary of the choices, the top of the project's tree, how to start it, the next three commands (`praxiflow`, `praxiflow verify`, `praxiflow add`), how to connect an agent (the commands that add `praxiflow` and `praxis-docs` to Claude Code or Codex, how any other agent adds them, and a first prompt) and, after the builder, the same project as answer flags. Without a terminal the run ends with the plain `Next steps:` list.
- **In a project.** `status`, `doctor` and `verify` use the same tokens: green for passed, yellow for warnings and notes, red for failures, bold headings, and each failure with its `file:line` and a one-line fix. Their plain text is snapshot-tested (`cli/tests/lifecycle/status.test.ts`, `cli/tests/lifecycle/doctorOutput.test.ts`, `cli/tests/verify/output.test.ts`).

Every command's `--help` starts with examples, then the usage, what it does and its options. `praxiflow schema --output <command>` prints the JSON Schema of each command's `--json` output (`config`, `create`, `options`, `propose`, `add`, `add-<generator>`, `doctor`, `diff`, `upgrade`, `verify`, `sync`, `explain`, `status`, `templates`, `feature`, `adopt`); they carry their format version in their title, and all but the generators' (`add-<generator>`) are committed in `cli/schema/`. `cli/tests/cli/outputSchemas.test.ts` validates real outputs, failures included, against them.

`praxiflow schema` alone prints the JSON Schema of `praxis.config.json` (`cli/schema/praxis.config.schema.json`). It refuses every combination the CLI refuses, including what this build cannot compose yet (Clerk beside Vue on Supabase, Clerk on Django, a frontend Docker image beside a serverless backend, a project name a target cannot use), with two exceptions its `$comment` names: `backend.capabilities.resolved` must equal the computed closure in catalog order, and a team preset is checked after it is merged with the files it extends. `cli/tests/cli/jsonSchemaAgreement.test.ts` compares the CLI's verdict with the schema's on 6,000 generated configurations and keeps a witness for each exception.

The 1.x flags still work with a one-line deprecation notice on stderr: `--type pro` (use `--type backend --architecture server --stack django|gin`), `--stack python-django|go-gin` (`--stack django|gin`), `--auth self-hosted` (`--auth jwt`), `--backend express` (`--stack express`) and `--cache redis` (`--capabilities redis-cache`).

The feature generators work on all five backends. A generator a project cannot run (for example `add job` without background-jobs, or `add endpoint` on a serverless platform) exits 2 with the command to use instead; the record's `generators` lists the ones a project has.

## Creating a project

`praxiflow [name]` and `praxiflow create [name]` are the same command. With no flags at a terminal it opens the builder. With `--quick`, answer flags or `--config` it asks nothing.

```bash
praxiflow my-app --quick
praxiflow api --type backend --stack gin --auth jwt --capabilities recommended
praxiflow shop --type fullstack --framework vite --pm pnpm --dry-run
```

| Option | What it does |
| --- | --- |
| `--quick` | Full-stack Next.js and Express, TypeScript, PostgreSQL, JWT, npm, no capabilities, no deployment files. Answer flags override single answers. |
| `--config <file>` | Read a [configuration or preset](https://praxissflow.netlify.app/docs/reference/configuration). Answer flags and the name override it. |
| `--custom` | The builder, which is the default at a terminal. It cannot be combined with answer flags. |
| `--out <dir>` | Write to this new folder instead of `./<name>`. |
| `--no-install` | Do not install dependencies or download template media. |
| `--no-git` | Do not run `git init`. It is skipped anyway inside a Git repository. |
| `--dry-run` | Print the plan (folder tree, modules, commands) and write nothing. |
| `--json` | One JSON document: the result, or the error. |
| `-h, --help`, `-v, --version` | Help, or the version. |

Each answer flag answers one builder question. A list takes commas, or the flag repeated.

| Flag | Values | When left out |
| --- | --- | --- |
| `--type` | `fullstack`, `backend`, `frontend` | `fullstack` |
| `--architecture` | `server`, `serverless` | `server` |
| `--stack` | `express`, `django`, `gin` | `express` |
| `--platform` | `convex`, `supabase` | `convex` |
| `--framework` | `next`, `vite`, `vue`, `astro`, `angular` | `next` |
| `--language` | `typescript`, `javascript` (the frontend's) | `typescript` |
| `--styling` | `tailwind-shadcn` | `tailwind-shadcn` |
| `--ui` | `starter` or a [template](https://praxissflow.netlify.app/docs/reference/configuration#landing-page-templates) | `starter` |
| `--database` | `postgres` | `postgres` |
| `--auth` | `none`, `jwt`, `clerk`, `supabase` (server); `platform`, `clerk` (serverless) | `jwt`, or `platform` |
| `--auth-options` | `social`, `fine-grained`, `none` | `none` |
| `--capabilities` | [capability names](https://praxissflow.netlify.app/docs/reference/configuration#capabilities), `recommended`, `none` | the recommended set on Django and Gin; none elsewhere |
| `--infrastructure` | `compose`, `kubernetes`, `terraform` | `compose` |
| `--cloud` | `aws`, `azure`, `gcp` | required with Terraform, refused without |
| `--environments` | `dev`, `prod`, `preview` | `dev,prod` |
| `--deploy` | `vercel`, `netlify`, `railway`, `render`, `docker`, `none` | `none` |
| `--package-manager`, `--pm` | `npm`, `pnpm`, `yarn`, `bun` | `npm` |

`--backend`, `--cache`, `--type pro`, `--stack python-django|go-gin` and `--auth self-hosted` are [1.x spellings](migration-from-1x.md), still accepted with a notice.

`praxis.config.json` records every choice: repeat a project with `--config`.

## praxiflow options

```bash
praxiflow options          # every question, its flag, values, default and rules
praxiflow options --json   # the same, with the reasons for each refusal
```

The answer to "what can I choose?". It reads nothing and writes nothing. `--json` adds `constraints`, which holds the capabilities each serverless platform refuses and the combinations this version cannot create yet.

## praxiflow propose

```bash
praxiflow propose "a booking site for my yoga studio where clients log in"
praxiflow propose "a Supabase backend for a todo app" --name todos --json
```

It turns a description into a configuration with a reason for each choice, and notes what Praxis does not generate. The rules are keyword rules on your machine: no network, no model, and the same words give the same answer. `--name` sets the project name.

It creates nothing. Save the printed configuration (the `config` field with `--json`) under a name such as `plan.json`, check it, then run `praxiflow --config plan.json`. The printed `npx praxiflow ...` command creates the same project without a file. Do not save the file as `praxis.config.json` in the folder you run from (Praxis refuses to create a project there).

## praxiflow schema

```bash
praxiflow schema                   # JSON Schema of praxis.config.json
praxiflow schema --output verify   # JSON Schema of verify --json
```

Prints a draft-07 JSON Schema. `--output` takes `config`, `create`, `options`, `propose`, `add`, `doctor`, `diff`, `upgrade`, `verify`, `sync`, `explain`, `status`, `templates`, `feature`, `adopt`, or `add-resource`, `add-endpoint`, `add-function`, `add-internal`, `add-job`, `add-migration`, `add-rpc`. Use it to validate what your script reads.

## praxiflow mcp

Starts the MCP server on stdio. It is meant to be started by an MCP client, not typed: see [Use Praxis with your agent](using-with-agents.md) for the setup and [MCP tools](#mcp-tools) for the inputs. It takes no options.

## Exit codes

Scripts and agents branch on these; they are part of the public contract (`cli/src/cli/exitCodes.ts`).

| Code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | The command ran and found problems: `verify` or `doctor` findings, failing tests, an invalid `praxis.architecture.json`; `add <module>` wrote the module and left steps to do (`status: "incomplete"`) |
| 2 | Usage error: an unknown command, option or value; a configuration Praxis refuses (any combination rule, such as Clerk beside Vue on Convex, social sign-in beside Clerk on a platform, or a capability Clerk on Supabase does not offer) or cannot compose; a missing required flag without a terminal; a project command run outside a project (`<folder> is not a Praxis project`, code `project_not_found`; `doctor` is the exception, reporting `config-missing` with exit 1); `sync` or `explain` in a project without `praxis.architecture.json`; `explain` with a path outside the project |
| 3 | Environment error: a tool the command needs (`docker`, `pdm`, `go`, `deno`, `supabase`) is missing; nothing was written |
| 4 | Composition error: a conflict or a missing anchor, including a `praxiflow add` conflict, or a destination that already exists; nothing was written |
| 5 | A step after generation failed (install, `git init`), including the install after `praxiflow add`: the project (or the added module) is kept and the finishing command is printed |
| 130 | Interrupted (Ctrl-C); staging was removed. SIGTERM exits 143 and SIGHUP 129, as shells expect |

With `--json`, a failure is printed as `{ "ok": false, "error": { "code", "message" } }` on stdout, a usage mistake included. Creating a project uses `usage`, `invalid_value` (with `flag`, `validValues` and a `suggestion`), `invalid_config` (every combination the validator refuses), `not_available` (a combination Praxis does not compose, listed by `praxiflow options` under `constraints.notAvailableYet`), `destination_exists`, `missing_tools` and `setup_failed`; an error it cannot classify is `error`. `sync`, `explain` and `status` use the codes `project_not_found`, `no_architecture_record`, `invalid_architecture_record` and `usage`; `add`, `doctor`, `diff` and `upgrade` use `project_not_found`, `usage`, `project_newer`, `add_conflict` (with `module` and `problems`), `install_failed` (with `result`) and `destination_exists`; `verify` uses `project_not_found`, `usage` and `missing_tools`. The MCP tools return the same documents. A command's own options may also come before its name: `praxiflow --json status` is `praxiflow status --json`.

## praxiflow verify

One command an agent runs after every change, with one machine-readable result.

```bash
praxiflow verify                # everything, as CI runs it
praxiflow verify --fast         # static checks and tests only
praxiflow verify --fast --json  # one JSON document for an agent
```

1. **Static:** dependencies, the architecture record, format, lint, type check (an Astro frontend uses `astro check`, a Vue one `vue-tsc`, an Angular one `tsc` with `tsconfig.app.json` and `tsconfig.spec.json`), the architecture check, the OpenAPI contract, `praxiflow doctor` and `doctor --architecture`.
2. **Tests:** unit, then integration against real services.
3. **Runtime** (left out by `--fast`): `docker compose up --wait` in its own Compose project (`praxis-verify-<name>-<folder>`, where the last part stands for the project's folder), migrations and seed data when the record names them, the health endpoints and capability probes, then `down --volumes`, whatever happened. Serverless backends run the platform's local stack instead.

Each check's command comes from `praxis.architecture.json` (`commands.<purpose>`), then a `package.json` script, then the stack's CI default. In a full-stack project the frontend has steps of its own, beside every backend: `static.frontend-lint`, `static.frontend-typecheck` and `tests.frontend` run its `lint`, `typecheck` and `test` scripts in `frontend/` (the generated frontends have no `typecheck` script, so the type check is the compiler named above; a JavaScript frontend has none). `--fast` runs them too: it leaves out the runtime phase and nothing else, on either side. Verify does not build the frontend on its own; the full run builds its image where the Compose file has one.

Verify writes only to a database it started, or one given to it on purpose: `PRAXIS_VERIFY_DATABASE_URL`, or in CI (`CI=true`) the job's `DATABASE_URL`. The `DATABASE_URL` of your shell or `.env` file is never used, nor any other variable there that holds a database address (`DIRECT_URL`): migrate, seed and the integration tests fail with `runtime/migrate`, `runtime/seed` or `tests/no-database` and run nothing when there is no such database, and every other command gets an address nothing listens on. The runtime phase does not start a Compose stack with a service whose database is outside it (`runtime/outside-database`), and gives volumes the Compose file names itself, or a folder mounted as PostgreSQL's data, a volume of its own for the run. On Convex, a deploy key or deployment named in the shell or a `.env` file is not passed on.

The runtime phase runs only when every static and test step passed. Required tools are checked before any step runs (exit 3).

`--json` prints exactly `{ "ok", "steps": [{ "id", "ok", "durationMs", "findings": [{ "file", "line", "rule", "message", "fix" }] }] }`; `praxiflow schema --output verify` prints its schema (also `cli/schema/verify.schema.json`). A finding in a step that passed is a note and does not change the exit code.

Each run outside CI is remembered on this computer for [`praxiflow view`](#praxiflow-view): results and durations only. `PRAXIS_HISTORY=off` turns that off.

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

It is safe to run at any time. A file you edited (or deleted) since Praxis wrote it is left alone, with action `skip`, unless `--force`: the fingerprints in `praxis.fingerprints.json` tell the two apart, and without them a file counts as Praxis's while it equals what the record gave before the sync. Files it writes get new fingerprints (and `praxis.config.json` the new digest), so `doctor` and `diff` stay exact. Running it twice changes nothing the second time, and the determinism check (`cli/scripts/runtime/determinism.mjs`) syncs every configuration with an architecture record in both of its runs.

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
api  . · Praxis 2.9.0

Architecture
  Backend       TypeScript + Express (server)
  Layers        root, config, platform, http, modules, jobs, db, tests
  Features      none yet
  Capabilities  none

Health
  ✓ doctor: no drift
  ✗ agent files: 2 stale: praxis.architecture.json, AGENTS.md
  ✓ version: up to date (2.9.0)

Can be added
  Modules       auth.jwt, auth.clerk, auth.supabase, auth.social,
                infra.kubernetes, infra.terraform.aws, infra.terraform.azure,
                infra.terraform.gcp and 3 more
  Capabilities  capability.redis-cache, capability.background-jobs,
                capability.scheduled-jobs, capability.email-tasks,
                capability.object-storage, capability.search,
                capability.realtime, capability.kafka and 16 more
  Feature code  praxiflow add resource <name>
                praxiflow add endpoint <module> <METHOD> <path>
                praxiflow add migration <name>

Next
  praxiflow sync
  2 agent files no longer match praxis.architecture.json and the code.
```

- **Architecture** comes from `praxis.architecture.json` when the project has one, else from `praxis.config.json`.
- **Health:** doctor's errors and warnings (the first three, then a count), the stale agent files, and the version: an upgrade is available when the running Praxis is newer than the one that wrote the project (`praxiflow upgrade --dry-run` lists what it would apply); a project written by a newer Praxis names `npx praxiflow@<that version>`.
- **Next** is the most urgent of: the writer's version, `doctor --fix` or `doctor`, `sync`, `upgrade --dry-run`, and otherwise `verify`.
- **Can be added** names modules by their 2.0 IDs (`auth.jwt`, `capability.<id>`, `infra.kubernetes`, `infra.terraform.<cloud>`, `deployment.<target>`), which `praxiflow add` takes.

The output is calm: colour only for meaning (green, yellow, red) and bold headings, no colour with `NO_COLOR`, `TERM=dumb`, in CI or when stdout is not a terminal, and no animation (see [Terminal output](#terminal-output)). Its rendered output is snapshot-tested in both modes (`cli/tests/lifecycle/status.test.ts`). `status` reads only and exits 0 whatever it finds; `doctor` is the check that fails. Outside a project, bare `praxiflow` starts the builder as before, and `praxiflow status` exits 2. `--json` prints the same facts (`praxiflow schema --output status`), with `ok` true when doctor found no error and no agent file is stale.

## praxiflow view

`praxiflow view` inside a project starts a read-only dashboard on `127.0.0.1`, prints its link and opens the browser (`--no-open` prints the link only; `--port <port>` chooses the port, a free one by default). Ctrl-C stops it (exit code 0). Outside a project it exits 2; a port already in use exits 3. It is for people: there is no `--json`, because agents read the same facts from `status --json`, `doctor --architecture --json`, `explain --json` and `verify --json`. The `view` MCP tool starts the same dashboard without opening a browser and returns its URL, for the agent to give the user.

A menu on the left opens one section at a time. The address keeps the section (`#health`) and the project, the button beside the theme switch reads the project again, and the period (3 months, 30 or 7 days) applies to every chart. Everything is drawn only from what the commands, the OpenAPI contract, Git and the history below say:

| Section | What it shows |
| --- | --- |
| **Overview** | The command to run next (as `status` says it, or `doctor --architecture` when only the architecture rules are broken), eight figures that open their section, how they moved in the period, findings over time, a table of the features, findings and latest commits, the capabilities and the choices in `praxis.config.json` |
| **Features** | A card for each feature folder: routes or functions, test files, findings and its last commit. Choosing one lists its findings, routes, changed files and commits beside what `praxiflow explain` says. On Express and Gin a route belongs to the folder that registers it, elsewhere to the feature its tag names |
| **Architecture** | The layers of `praxis.architecture.json`, with an arrow from each to every layer it may import (dashed when only another feature's public entry is allowed), the features inside their layer, and `doctor --architecture`'s findings with file, line, rule and fix. Choosing a layer, a feature or a finding explains it |
| **API** | Every operation in the OpenAPI contract by its tag. On Convex the functions, HTTP routes, scheduled jobs and tables; on Supabase the Edge Functions, whether each needs a verified JWT, and the tables. With a filter |
| **Environment** | The variables each module declares in `.env.example`, each marked set or missing in the `.env` beside it. Only names are read from `.env`; no value is ever read into a response |
| **Health** | `doctor --architecture` as a checklist, its problems and notes, and what `doctor --fix` would change |
| **Verify runs** | **Run verify**, in the header and the only action on the page, runs `praxiflow verify --fast` with the same engine and streams each step as it finishes (Server-Sent Events). Below it: how long each run took and whether it passed, the steps of the latest run beside the one before it, and the list |
| **Trends** | Architecture findings, other problems, edited files, missing variables, features and routes over time |
| **Files** | How many files are still as Praxis wrote them, `diff --stat` (line counts, never lines), the agent files, and what is left alone |
| **Activity** | Commits per day and per feature of the last 90 days, from Git, and what is not committed yet |
| **Add and upgrade** | What `upgrade --dry-run` would change and what it would leave to you, the feature generators, and every capability and module `praxiflow add` accepts, ready to copy |
| **Projects** | The projects on this computer that `view` or `verify` ran in and that still exist. Choosing one opens it in the same page |

Every chart has its numbers as a table and can be read with the arrow keys. A serverless project lists functions in place of routes. A frontend-only project has no layers, features or API of its own, so its menu leaves those sections out.

**History.** `view`, `verify` and the `verify` MCP tool each add a line to a file in your own state folder, one file per project, readable only by you:

| System | Folder |
| --- | --- |
| macOS | `~/Library/Application Support/praxis/view` |
| Linux | `$XDG_STATE_HOME/praxis/view`, by default `~/.local/state/praxis/view` |
| Windows | `%LOCALAPPDATA%\praxis\State\view` |

A line holds the project's folder and name and, for a look at the project, its counts, or for a verify run, the names, results and durations of its steps. It holds no code, no text of a finding and no environment variable, and Praxis sends it nowhere. A look that finds the same counts on the same day adds nothing, and the oldest lines go once the file passes 1 MB. `PRAXIS_HISTORY=off` turns the history off, `PRAXIS_STATE_DIR` moves it, and it is off in CI (`CI` set). Delete the folder to forget everything.

Security: the server binds `127.0.0.1` only and every request needs the random per-session token from the printed link (the page then keeps it in an `HttpOnly`, `SameSite=Strict` cookie and removes it from the address bar). A request whose `Host` is not `127.0.0.1:<port>` is refused (DNS rebinding), as is any request with a foreign `Origin` or a cross-site `Sec-Fetch-Site`; `POST /api/verify` also requires the page's own `Origin`. The server serves no project file: its routes are `GET /`, `GET /api/data`, `GET /api/history`, `GET /api/projects`, `GET /api/explain?path=<project path>` (absolute paths and `..` are refused), `POST /api/verify` and `GET /_next/static/<file>` for the page's own scripts, style and typeface. `project=<id>` chooses another project by an id `GET /api/projects` lists; it is looked up there and is never a path. Git is asked without optional locks, signature checks or a file system monitor, so reading a repository neither changes `.git` nor starts a program its settings name. The page is built with shadcn/ui components from `cli/gallery-app` ahead of a release (`npm --workspace cli run ui:gallery`) and ships with the package: a strict Content-Security-Policy that names its inline scripts by hash, and no external request. It follows the system's light or dark theme and has a switch for it, with reduced-motion support and keyboard navigation. `view` writes nothing in the project. Tests: `cli/tests/view/`.

## praxiflow templates

```bash
praxiflow templates                                    # pick a template or the starter page; waits up to 10 minutes
praxiflow templates --framework next --json            # only what ships for Next.js; prints one result
praxiflow templates --framework vue --out ../new-look  # and write a frontend-only project with the pick
```

`templates` opens the local gallery the builder uses (see [UI templates](ui-templates.md#gallery-boundary)), prints its address and waits for the person to pick. It works outside a project.

| Flag | What it does |
| --- | --- |
| `--framework <next\|vite\|vue\|astro\|angular>` | List only what ships for the framework; `--out` writes Next.js without it |
| `--out <dir>` | Write a frontend-only project with the pick into that new or empty folder (no install, no `git init`) and list the files to copy: those a template changes over the starter page, without Praxis's records and agent files |
| `--language <typescript\|javascript>` | The language `--out` writes; TypeScript by default |
| `--timeout <seconds>` | How long to wait; 600 (10 minutes) by default |
| `--json` | One result with the picked `id` and, with `--out`, the folder and `files` (`praxiflow schema --output templates`); the gallery address goes to standard error |

An agent with a terminal on the person's computer uses this, or the `choose_template` and `template_choice` MCP tools; a chat without a terminal uses the website's preview links. There is no command that swaps the template of an existing project: the agent copies from an `--out` folder, as [Change the template of a project](https://praxissflow.netlify.app/docs/stacks/templates#change-the-template-of-a-project) describes.

## praxiflow feature

From 2.6.0.

```bash
praxiflow feature seo                                                   # in the frontend's folder
praxiflow feature design                                                # at the repository root
praxiflow feature jwt-auth --stack express --out ../jwt-reference       # reference code to port
```

`feature` gives a project Praxis did **not** generate one Praxis feature. It is one command, not three, because all of them do the same thing: compose a project with today's templates in a temporary folder, take the files of one feature from it, write them where nothing exists yet, and return the rest of the work as steps. The feature is an argument, so a new one needs no new command, flag set, schema or MCP tool.

| Feature | Writes | Where |
| --- | --- | --- |
| `seo` | The files of [SEO and AI search](standard-frontend-architecture.md#seo-and-ai-search) for the framework, with the name and description from `package.json` in `site.json`. A project with a TypeScript Vite config also gets `seo.d.mts`. | The project, or `--out` |
| `design` | The four skills of the [design kit](design-kit.md) in `.claude/skills/`, and a `DESIGN.md` with its design decisions section when there is none | The project, or `--out` |
| A backend capability | **Reference code, not a drop-in**: `files/` (each new or changed file in full), `changes.diff` (the lines that change in files every Praxis project has) and `README.md` (what is there and how to port it) | `--out`, required |

| Flag | What it does |
| --- | --- |
| `--framework <next\|vite\|vue\|astro\|angular>` | `seo` only. Without it the framework is read from `package.json`; `vite` fits any single-page app built with Vite. |
| `--stack <express\|django\|gin\|convex\|supabase>` | Backend capabilities only, required |
| `--project <dir>` | The project's folder; the current one by default. For `seo`, the folder with the frontend's `package.json`. |
| `--out <dir>` | A new or empty folder to write to instead of the project |
| `--json` | One result: `out`, `files`, `skipped` (path and reason), `steps` (`file`, `do`, `code`) and `reference` (`praxiflow schema --output feature`) |

- **Nothing is overwritten.** A file that exists is left alone and listed under `skipped`. So is a Next.js route whose address another file serves (`app/robots.ts` or `public/robots.txt` for `app/robots.js`), because two of them fail the build, and a skill whose folder exists, as a whole. Files are created exclusively, all or none, and never through a link that leaves the folder.
- **Nothing existing is edited.** Adding the plugin to `vite.config`, the metadata to a layout or a variable to `.env` is a step with its code, quoted from the templates.
- **`seo` refuses** the Next.js Pages Router, Angular rendered on a server, and frameworks it has no files for (Nuxt, SvelteKit, Remix, React Router's framework mode and others), with the valid values. It fits the routes to `output: "export"` and `cacheComponents` in `next.config`, and to `output: "server"` in the Astro config, by reading that file's text: a setting computed elsewhere is not seen.
- **Backend capabilities** are the 21 that do not need Kubernetes: infrastructure describes a whole Praxis project. The code is the difference between the project with the capability and the same one without it, so it includes what the capability builds on (`email-tasks` has the queue and the cache) and nothing else. Convex and Supabase refuse the ones that do not apply there; sign-in on those two is part of every generated project, so there is no separate code for it.

In a project Praxis generated, use `praxiflow add`.

Code: `cli/src/cli/feature.ts`, with the list of features in `cli/src/cli/catalog.ts`. Tests: `cli/tests/cli/feature.test.ts`.

## praxiflow adopt

From 2.6.0.

```bash
praxiflow adopt --check        # in the project's folder: can it be adopted, and what would change?
praxiflow adopt                # start: writes praxis.adoption.json and gives the steps of stage 1
praxiflow adopt --next         # check the current stage; when it passes, go to the next
```

`adopt` brings a repository Praxis did not generate onto the Praxis architecture, in place. The plan and its decisions are in `docs/superpowers/specs/2026-12-29-adopt-existing-project.md`. What follows describes Express backends: TypeScript with ES modules, Express 5, Prisma 7 on PostgreSQL with a history in `prisma/migrations`. The stages and the rules are the same for every stack; what another one does its own way is under [Other stacks](#adopt-on-other-stacks). The application is at the repository's root, or in a folder of it.

**A backend in a folder.** `praxiflow adopt --project server`, or `adopt` inside `server/`, adopts that folder where it is, beside `web/` or a mobile app. Everything Praxis writes goes in the folder, and every later command works there or with `--project server`. Changes, commits and uncommitted work of others elsewhere in the repository do not matter to it. Praxis changes no file outside the folder; the steps ask the agent to change four at the repository's root, because they are read only there: a CI workflow for the folder (written, ready to copy, in the reference folder), `dependabot.yml`, `AGENTS.md` and `CLAUDE.md`, and `.mcp.json`. The folder must build on its own: `workspace` means its lockfile is that of a JavaScript workspace above it, `outside-code` that it imports files beside it, and each says what to do. The design is in `docs/superpowers/specs/2026-12-29-adopt-backend-in-a-folder.md`.

`--check` reads the repository and writes nothing. Its report has:

- `blockers`: every reason the repository cannot be adopted as it is, each with a stable `code` and what to do. A stack Praxis has no template for (NestJS, Fastify, Rails, FastAPI) is `stack-unsupported`. A dirty tree and the default branch are blockers too.
- `detected`: the entry file, the build, start and test commands, the port, the names of the environment variables, the migrations, the CI and hosting files, and the routes. Routes are found by reading the code, through imported routers, factories and `use("/prefix", router)`; a path built at run time is not seen.
- `config`: the configuration the project would get. Sign-in is always `none`: the project's own stays its own code.
- `changes`: the files and packages stage 2 would add, and the files later stages add or merge, with the reason each one waits.

It exits 1 when there are blockers. It never reads a `.env` file, and never repeats a value: a database address written in the code is reported by file and line.

`adopt` writes `praxis.adoption.json`: the configuration (or the one from `--config`, which may only name the project), the commit it started from, the stage, and what the agent completes. `app` says how the application is built, started and tested; `routes` lists every route; `environment` holds test values for its variables; `apiPrefix`, `runtime` and, for a backend in a folder of its repository, `folder` become the fields of that name in `praxis.architecture.json`, and `exclude` the one in `praxis.config.json`. `testsLeftOut` names the project's tests that need a service `adopt` does not run, and `accepted` the changes to its answers the person wants. `praxis.config.json` is written in stage 4 only, so until then every other project command refuses.

| Stage | The agent | `--next` passes when |
| --- | --- | --- |
| 1. Record behaviour | Completes the list of routes with the person, and writes `test/behaviour/*.behaviour.mjs`: tests for Node's own runner that send requests to `BASE_URL` and import nothing from the project | The project installs, builds and passes its own tests. The behaviour tests pass on the unchanged code, reach every listed route with an answer below 400 (or the route has a `note` saying why it cannot), find no route the list lacks, pass a second time on an empty database, and fail against a server that answers everything wrong |
| 2. Add what is missing | Installs the added packages and adds the model and generator the steps give to `prisma/schema.prisma` | The same, with the behaviour tests unchanged, every earlier migration byte for byte what it was, the application still starting from its old entry, and every answer what it was |
| 3. Move the code | Moves each feature into `src/modules`, merges the composition root, and copies tests and settings from the reference folder the steps name: what Praxis writes for a new project with this configuration, with one generated module as the example. It does not change business logic | The behaviour tests pass unchanged and every answer is what it was; the start command, port and variables are what they were; the old entry is gone; `exclude` covers nothing the commands work on; and, on a copy that has the Praxis records, `verify --fast` has nothing to say, notes included, and `add endpoint` can work on every module |
| 4. Hand over | Completes the decision record, joins its own `AGENTS.md` and README with Praxis's, and adds `verify` to its own CI | On a copy, the full `verify` passes, then again after `add resource`, and `add endpoint` on every module. `praxis.adoption.json` and `praxis.adoption.answers.json` are removed, and the project is a Praxis project |

When stage 1 passes, Praxis writes the files of stage 2: `src/config`, `src/platform`, `src/http` (without the router), `openapi/openapi.yaml` and a migration for the `idempotency_keys` table, dated after the project's last one. It adds the packages they import to `package.json`. Nothing runs these files yet. A file the project already has is never written, and a file that imports one of those waits for stage 3. So does everything that changes how the project is built, tested, started or deployed: a `Dockerfile` that appears early makes some hosts build the project differently.

**The answers.** The behaviour tests check what the agent thought of; `adopt` records the rest. In stage 1 it runs them twice and keeps, for each route and status, the fields and types of the JSON, the content type, the headers and the names of cookies, in `praxis.adoption.answers.json`: names, never values. It also asks for each `GET` route without signing in, with a trailing slash and in capitals. The later stages compare. A field that is gone or new, another type, a missing header or status, a list that lost its order (when six or more items showed one) is `adopt/answer-changed`; another treatment of paths is `adopt/path-matching`. What differed between the two first runs is not compared, and a difference is reported only when a second run shows it too. A change the person wants goes under `accepted` in `praxis.adoption.json`, as `{ "route", "what", "reason" }`, and from there into the decision record, next to the start commands that changed and the tests that were left out.

**The business logic.** Moving and splitting files is the work of stage 3; changing a condition, a calculation, a query, a message or the order of effects is not, and the first step says so. When stage 3 passes, and again in stage 4, `adopt` compares every function of the start commit with the committed code (`logic` in `--json`). It is a list for a person to read, and never stops a stage.

- A function is found again by its name, its route, or the code it has. What it did may be spread over the functions the new one calls: a handler is compared with its route, service and repository together. Comments, types, formatting, import paths, new names for variables and constants that got a name do not count.
- `same` counts the functions with the same code and `moved` those that were split or connected in another way with nothing found missing. `functions` has the rest: each with its old and new place and its `differences`, a `kind` with the code `before` and `after`. Changed and lost decisions come first, new ones after.
- A check before a route's handler, such as `requireAdmin`, is looked for beside the new handler and on its router. A condition that stopped the function and no longer does is a changed condition.
- A lost check, query field or text that some other function still has is listed with that place under `elsewhere`.
- Tests, settings and generated clients are not compared, and code Praxis writes itself is not listed as new. A text that may be a secret is not repeated.

The list goes under "Code to read" in the adoption's decision record. The agent shows it to the person, puts back what the move did not need, and writes the reason beside the rest. The last `--next` names the entries the record does not have. The comparison reads code and does not run it, so it supports the review of the pull request and does not replace it.

**Where the checks run.** `--next` needs a clean Git tree on a branch of its own. It copies the committed files to a temporary folder, without any `.env` file (a committed one included) and without links that lead out of the project. Its commands get a small environment: `PATH`, `HOME` and the like, the values under `environment`, and every database variable set to a PostgreSQL that `adopt` starts in Docker on `127.0.0.1` and removes. Nothing else from the shell is passed on, and the credential files of AWS, Google Cloud, Azure and `psql` are pointed at nothing. The project itself is not touched until every check passed, and then all files are put in place or none, so an interrupted run (exit code 130) leaves it as it was.

When stage 3 passes, Praxis writes the records it just checked: `praxis.config.json`, `praxis.architecture.json`, `praxis.fingerprints.json`, the agent files and two decision records. The fingerprints are those of the files this version writes, as for a generated project, so the project's own versions count as edited: `doctor` finds no drift, and `upgrade` never overwrites them. `exclude` starts with three entries: the template's own copy of the idempotency migration, `ci.yml` where the project has workflows, and `.npmrc`, whose `engine-strict` would stop an install on a host with another npm. For a backend in a folder it has `.github/` and `.gitleaks.toml` instead of `ci.yml`.

This does not make the run harmless for other services: the application starts for real, so give it test values that cannot send mail or charge cards.

A finding has the same fields as one of `verify`: `file`, `line`, `rule` (`adopt/<rule>`), `message` and `fix`. The exit code is 1 with findings or blockers, 2 when no adoption has started or `praxis.adoption.json` is not valid, and 3 without Docker. To undo an adoption, delete the branch.

### Adopt on other stacks

From 2.8.0.

**Express with a frontend.** The two are adopted as one project when they are in one package, in two folders with no other project beside them, or in a workspace that lists both. When the repository also holds other projects, `praxiflow adopt --check` prints a configuration; save it outside the repository and pass it with `--config` to adopt the two together. The folders become `backend/` and `frontend/` in stage 3, and every other folder stays. Lockfiles stay where they are; one package becomes a workspace that keeps its lockfile and the scripts at the root. In `praxis.adoption.json`, `app` is about the backend's folder, and `frontend` has the build command, the folder it writes to, test values for the variables the build reads, and `accepted`: changes to the frontend that the person wants now, by file, page, request or `build`, each with a reason. The behaviour tests are in `test/behaviour` at the project's root. The frontend's code does not change, apart from import paths: its files, pages, requests and the files its build writes are compared. No test looks at the screens.

On Express, with or without a frontend, "Code to read" also lists limits that came with Praxis's files and migrations that are not Praxis's. New rules are `adopt/layout`, `adopt/compose-place`, `adopt/frontend-changed`, `adopt/frontend-pages`, `adopt/frontend-requests`, `adopt/frontend-build`, `adopt/frontend-output`, `adopt/frontend-check`, `adopt/schema-changed` and `adopt/migration-order`.

**Supabase.** `adopt` needs `supabase/config.toml`, a migration history that can be applied to an empty database, and nothing but the backend beside it. The checks need Docker, the Supabase CLI and Deno, and start a whole local Supabase of their own, linked to no project. `praxis.adoption.json` has `tests` (the command for the functions' own tests, and the pgTAP suites), `environment` (test values, never a real secret), `routes` (`/functions/v1/<name>`, `/rest/v1/<table>`, `/rest/v1/rpc/<function>`) and `adopted` (what was there on the first day; leave it as it is, unless a finding says what to write). Behaviour tests send what they test to `BASE_URL` and make users and data at `SUPABASE_URL`; `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `MAILPIT_URL` are set for them. A provider whose address is written in the code gets the tests' requests, so send nothing there that could count, cost or reach a person.

An adoption adds no migration, function or setting, and the whole database is compared: one difference in a policy, a grant or a function's body stops the stage. What arrives from the main branch meanwhile is accepted by name, each change on its own: `{ "route": "database", "what": ["migration 20260101000000_notes.sql", "table public.notes", "function late-news", "setting auth.minimum_password_length"], "reason": "..." }`. The finding gives the text to copy. Its rules are `adopt/database-changed`, `adopt/migration-added`, `adopt/migration-changed`, `adopt/verify-jwt-changed`, `adopt/config-changed`, `adopt/function-gone`, `adopt/function-added`, `adopt/adopted-changed`, `adopt/start-changed`, `adopt/ignored-file`, `adopt/old-path`, `adopt/root-imports` and `adopt/generators`.

**Convex.** `adopt` needs Convex 1.39 or later, functions in TypeScript in `convex/`, a schema, a lockfile and committed generated code. A frontend beside it stays as it is. No Docker is needed: the checks run a local Convex backend of their own, without an account, which Convex downloads the first time. A function's path is its file, so every file with functions stays where it is and registers the same functions, and only their code moves to the `handler.ts` of a feature.

In `praxis.adoption.json`, `functions` lists the public functions and `routes` the HTTP routes; `--next` compares both with the local backend and names what is missing. `app` has only `build` and `test`, and neither may work on a deployment (`adopt/deployment-command`). Behaviour tests call a function at `$BASE_URL/api/run/<file>/<function>` and a route at its own path. The header `x-test-identity: {"subject":"ann"}` signs a request in as that user, and a function that throws answers 560.

Functions, HTTP routes, tables, indexes and scheduled jobs are compared exactly with the old code's in every later stage. `merged` names those that a merge from another branch added or changed meanwhile (`"function orders:refund"`, `"table orders"`); a merged function or route also goes under `adopted`, and `--next` gives the exact entry. When `convex/_generated` is not current, `--next` says where the files Convex generated are, to copy from. In `--json`, `logic.functions[].differences[].kind` can be `statement`.

**Gin.** `adopt` needs Go 1.25 or newer (1.26 when the project uses goose only as a command), Gin 1.9 or newer, pgx 5.5 or newer on PostgreSQL, a committed `go.sum`, and one folder of goose or golang-migrate files. The checks need Go, Docker and the network.

In `praxis.adoption.json`, `app.build` is the command that builds the program; add build tags there when a sign-in for tests needs one. `migratesAtStart` says whether the application applies its migrations itself. A handler for every other path is listed as `GET /*path` and `GET /`. Stage 2 adds one migration, for the tables `idempotency_keys` and `service_metadata`; nothing uses them until the Idempotency store is turned on. In stage 3 the migrations move unchanged to `db/migrations`, `cmd/server` becomes `cmd/api`, and `cmd/migrate` applies the migrations with the project's own tool. The database schema, the server's timeouts, Gin's settings and the database pool are compared with the old code's.

**Django.** `adopt` needs Django 6, Django REST framework, psycopg 3, migrations for every app with models, one `DATABASE_URL`, and `uv.lock` or `pdm.lock` beside `manage.py`. The checks need Docker and the project's tool, and start the project with its host's own command and settings module. In `praxis.adoption.json`:

- `accounts` are commands that run after the migrations on every empty database, for an account no route can make; `createsuperuser --noinput` or the project's own command is proposed.
- `legacyModules` are files that stay at their old place and only import from the new one.
- `settingsChanged` takes a change to a setting that you want, with its reason, and the decision record lists it.
- `environment`: an empty value means that the variable is not set.
- `app.postgresImage` names the PostgreSQL the checks run on.

Stage 3 stops when a table, a recorded migration, a URL, a permission class or a setting is not what it was. An adopted API starts while PostgreSQL is away if it did so before: the reference leaves the start check of a new project out. An API that serves its own OpenAPI document shows Praxis's health probes in it afterwards; accept that change under `accepted`.

Code: `cli/src/adopt/`. What a stack does its own way is behind the interface in `stack.ts`, in a folder of `stacks/`; how to add one is in `docs/superpowers/specs/2026-12-30-adopt-stacks.md`. The comparison is `logic.ts`, which knows no language or framework, with a reader per language (`logicTypescript.ts`) and what is Express's in `stacks/express/checks.ts`. Tests: `cli/tests/adopt/`, with an Express API Praxis did not write as the fixture. `PRAXIS_ADOPT_E2E=1 npx vitest run tests/adopt/e2e.test.ts` runs a whole adoption, done by hand in `handAdopted.ts`, with the real npm, Prisma, PostgreSQL, Compose and Jest, then `verify`, the generators, `add`, `doctor` and `upgrade` on the result: once in a repository of its own, once as the folder `server/` of a larger one. Every other stack has an `e2e.test.ts` of its own in `cli/tests/adopt/stacks/<id>/`; on Django, `PRAXIS_ADOPT_TOOL=uv` or `pdm` picks one tool. `PRAXIS_ADOPT_GRADE=<folder>` runs the fixture's behaviour tests against an adoption of the same API that an agent did.

## praxiflow upgrade

```bash
praxiflow upgrade --dry-run          # what this version would change; writes nothing
praxiflow upgrade                    # apply the safe changes, list the rest
praxiflow upgrade --json             # the report as JSON (praxiflow schema --output upgrade)
praxiflow upgrade --out ../shop-2    # a 1.x layout: a 2.0 project in a new folder
```

`upgrade` composes the project's `praxis.config.json` with the running version's templates and compares file by file, using `praxis.fingerprints.json`:

| The project's file | Today's template | What upgrade does |
| --- | --- | --- |
| as Praxis wrote it (matches its fingerprint) | differs | **applies** today's version |
| not there, never fingerprinted | new | **creates** it |
| edited since Praxis wrote it | changed since Praxis wrote it | lists it under `manual` (`edited`) |
| deleted after Praxis wrote it | changed since Praxis wrote it | lists it (`deleted`); it is not created again |
| edited or deleted after Praxis wrote it | the same as Praxis wrote it | nothing: the change is the project's own (`praxiflow diff` shows it) |
| of unknown origin (a `null` fingerprint) | differs | lists it (`unknown-origin`) |
| the project's own, at a path the templates now write | differs | lists it (`added-by-project`) |
| fingerprinted | no longer written | lists it (`removed-by-template`); upgrade never deletes a file |
| infrastructure of a project with Terraform, as Praxis wrote it or new | differs | lists it (`infrastructure`) |

The last row covers `infra/terraform/`, `k8s/`, `docs/disaster-recovery.md` and `.checkov.yaml` when the project has Terraform. Praxis cannot know whether that Terraform is applied, and a renamed or changed resource in a new version would make the next `terraform apply` replace a live one. The manifests go with it because they share names, addresses and network ranges. A project that was never applied can take all of them from a fresh copy (`praxiflow --config praxis.config.json --out <new folder>`).

Files that hold secrets (`.env`), lockfiles and later decision records are never touched. `praxis.config.json` is rewritten for the new version (schema version 4, today's modules, fields Praxis does not write kept), the fingerprints follow the files it wrote, and a decision record (`docs/decisions/NNNN-upgrade-to-praxis-<version>.md`) lists what was applied and what was left. Running it again changes nothing. A project without valid fingerprints is not changed: `praxiflow doctor --fix` records them first. A project written by a newer Praxis is refused (exit 2, `project_newer`).

A project with the Praxis 1.x server layout (Express `src/lib/`, Gin `internal/httpserver/`, Django helpers at the top of `core/`) is never restructured in place (spec 14). `upgrade` explains the layout change and lists the project's own files under `layoutChange.moves`, each with where it belongs in the 2.0 layout (`src/lib/env.ts` to `src/config/index.ts`, `src/routes/orders.ts` to `src/modules/orders/routes.ts`, `internal/httpserver/` to `internal/http/`, `core/middleware.py` to `core/http/middleware.py`, a Django app to `modules/<app>/`, …). With `--out <dir>` it generates a 2.0 project from the same, normalised configuration into that new folder (no install, no `git init`; a folder that exists exits 4) and changes nothing in the old one. `upgrade` exits 0 whenever it ran, whatever is left for a person.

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
| `doctor`, `doctor --fix` | `doctor`, `doctor_fix` | `project`, `strict`, `ignore`, `architecture`, `force` |
| `diff` | `diff` | `project`, `stat` |
| `upgrade` | `upgrade` | `project`, `dryRun`, `out` |
| `sync` | `sync` | `project`, `dryRun`, `force` |
| `explain <path>` | `explain` | `project`, `path` (relative to `project`) |
| `status` | `status` | `project` |
| `view` | `view` | `project`, `port` (returns the dashboard's URL; it keeps serving while the MCP server runs) |
| `client <openapi> --out <dir>` | `client` | `project`, `openapi`, `out`, `force` |
| `verify` | `verify` | `project`, `fast` |
| `add resource <name>` | `add_resource` | `project`, `name`, `fields`, `dryRun` |
| `add endpoint <module> <METHOD> <path>` | `add_endpoint` | `project`, `module`, `method`, `path`, `dryRun` |
| `add job …` | `add_job` | `project`, `module` (left out on Supabase), `name`, `schedule`, `function` (Supabase), `dryRun` |
| `add migration <name>` | `add_migration` | `project`, `name`, `dryRun` |
| `add function …` | `add_function` | `project`, `feature` (Convex), `name`, `auth`, `kind`, `dryRun` |
| `add internal <feature> <name>` | `add_internal` | `project`, `feature`, `name`, `dryRun` |
| `add rpc <name>` | `add_rpc` | `project`, `name`, `role`, `dryRun` |

`choose_template` (`framework`, `language`, `timeout`) and `template_choice` (`id`, `out`) are the MCP side of `templates`, in two calls so that an agent does not time out while the person browses: `choose_template` starts the gallery, opens the browser and returns at once with the address and an ID; `template_choice` returns the pick, or `waiting`, and with an `out` folder writes a frontend-only project with the pick there.

`feature` (`feature`, `framework`, `stack`, `project`, `out`) is `praxiflow feature <name>`, for a project Praxis did not generate. `cli/tests/cli/feature.test.ts` compares its inputs and output with the command's.

`adopt` (`project`, `check`, `next`, `config`) is `praxiflow adopt`. A blocked adoption or a finding is a normal result with `ok: false`, as a failing `verify` is. `cli/tests/adopt/check.test.ts` compares it with the command.

Before a project exists, `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project` serve the builder. The parity test checks each command's flags against its tool's inputs (`--json` is how the CLI asks for the document every tool returns, `--exit-code` is the tool's `changed`, and `install` stands for `--no-install`, off by default for agents because installs take minutes), and compares the CLI's `--json` output with the tool's for `doctor`, `diff`, `add_module`, `upgrade`, `sync`, `explain` and `status`. The Claude Code plugin's skill (`plugin/skills/praxiflow/SKILL.md`) teaches the flow: propose, create, the generators for every feature, edit, verify.
