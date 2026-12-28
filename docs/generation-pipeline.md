# Generation pipeline

## End-to-end sequence

```mermaid
flowchart TD
    A[argv] --> B{command mode}
    B -->|help / version| H[print and exit]
    B -->|custom without a terminal| U[print non-interactive usage, exit 2]
    B -->|schema / options / propose| S[print and exit]
    B -->|mcp| M[MCP server on stdio]
    B -->|config| L[load JSON, follow extends, drop run-time flags]
    B -->|quick| Q[quickConfig defaults]
    B -->|answer flags| F[flags over builder defaults]
    B -->|custom| P[interactive questions]
    L --> V[validateConfig + per-target name rules]
    Q --> V
    F --> V
    P --> V
    V --> DR{--dry-run?}
    DR -->|yes| X[compose in a private temp folder, list files, remove it]
    DR -->|no| T[destination check, parent Git repository, required tools on PATH]
    T --> R[resolveModules]
    R --> C[composeProject in staging directory]
    C --> O[write praxis.config.json intent record, AGENTS.md, ARCHITECTURE.md, CLAUDE.md]
    O --> N[atomic rename to destination, chmod 755]
    N --> I{install?}
    I -->|yes| PM[run selected package/tool manager]
    I -->|no| G
    PM --> G{git init?}
    G -->|yes, not inside a repository| GI[git init]
    G -->|no| D[return destination]
    GI --> D
```

## 1. Command parsing

The parser accepts the canonical no-subcommand form, the compatibility `create` alias, and the subcommands `schema`, `options`, `propose`, `mcp`, `verify`, `completion` and `help`. The commands that work on an existing project (`add`, `doctor`, `diff`, `upgrade`, `client`, `sync`, `explain`, `status` and `view`) are dispatched before it, in [`cli/src/index.ts`](../cli/src/index.ts). A project named after a command is created with `praxiflow create <name>`. Options are declared in one table (`OPTIONS`), which also feeds `--help`, so a new flag is one entry. It accepts `--flag value` and `--flag=value`, and resolves help, `--version`/`-v`, project name, quick/config modes, the answer flags, `--out <dir>`, `--no-install`, `--no-git`, `--dry-run` and `--json` without prompting. `--help` and `--version` win wherever they appear, so `praxiflow my-app --help` prints help. Invalid combinations fail before the workflow begins; an unknown option names the nearest one.

The answer flags (`--type`, `--language`, `--framework`, `--styling`, `--ui`, `--backend`, `--database`, `--auth`, `--cache`, `--deploy`, `--package-manager`, `--stack`, `--capabilities`, `--cloud`) come from the question catalog in [`cli/src/cli/catalog.ts`](../cli/src/cli/catalog.ts), the same table that `praxiflow options`, the JSON Schema and the MCP server read. Each value is checked when the flag is parsed, and an unsupported one is rejected with the valid values. A flag that does not apply to the project type (for example `--database` on a frontend) is a usage error.

With `--json`, stdout carries exactly one JSON document: the result, or `{"ok": false, "error": {...}}` with a stable code (`usage`, `invalid_value`, `invalid_config`, `destination_exists`, `missing_tools`, `setup_failed`, `cancelled`, `not_available`, `error`) and, for an unsupported value, the value, the suggestion and the valid values. Child install and Git output is sent to stderr.

The interactive builder needs a terminal on stdin and stdout (and no `CI` or `TERM=dumb`). Without one, the CLI prints the non-interactive usage and exits with code 2 instead of failing inside the prompt library. `--quick` with a name, answer flags with a name, and `--config` run without a terminal and print plain lines with no splash, spinner or ANSI codes; `--config` and answer flags are plain even at a terminal, and `--json` never prompts. Plain output still names each step with its duration (`Generated 28 files in site (0.3s)`), and the tools' own output passes through unchanged, so CI logs keep it.

A first argument that is a near miss of a command (`praxiflow doctr`) is still taken as a project name, but the run says which command it probably meant: as a warning before the builder's questions, or ahead of the non-interactive usage. Only names of four letters or more one edit away (two for commands of six letters or more, such as `doctor` or `propose`) count, so names such as `app`, `api` or `clients` are not flagged. Unknown options and unsupported values name the nearest valid one, including a value only one valid value starts with (`--type front` suggests `frontend`, `--capabilities redis` suggests `redis-cache`).

Authoritative code: [`cli/src/cli/command.ts`](../cli/src/cli/command.ts).

## 2. Configuration acquisition

- **Custom:** the interactive builder (`cli/src/workflow/builder.ts`) is a state machine over the answers, in the order of spec 4.1. It asks the project name and what you are building. A backend asks the architecture. A server then asks the language and framework, shows PostgreSQL as fixed, and asks authentication and its options, the capabilities (grouped, with the recommended ones the stack supports ticked), infrastructure, the Terraform cloud when Terraform is chosen or implied, and the backend deploy targets. A serverless backend asks the platform, authentication, the capabilities that apply (refused ones shown with the platform's reason) and the environments. A frontend asks the framework, the language, the design (a landing-page template is offered on every framework it ships for, which is all five) and its deploy targets; in a full-stack server project Docker is not asked there, because the engine keeps one deployment list, so the backend deploy targets answer decides Docker for both sides (`sharesDocker` and `frontendDeployment` in `cli/src/workflow/answers.ts`). Then come the package manager for the Node parts, and install and Git unless `--no-install`, `--no-git` or an enclosing repository already decided them.
  - Each question is a step that knows when it applies and what it offers given the earlier answers. The machine asks the first step that applies and has no answer, or whose answer the other answers rule out; that one is asked again with a note giving the reason.
  - Options this build cannot compose (the `PENDING` list in `config/transition.ts`) and options other answers rule out (JavaScript with Angular, social sign-in with Clerk) are shown disabled with the reason. They are never offered and then refused.
  - Each option has a one-line hint ("not installed" for a package manager missing from `PATH`) and the cursor starts on the recommended one; only the landing-page template is labelled "(recommended)". Pressing Enter through every question gives full-stack Next.js and Express with PostgreSQL, JWT, the recommended capabilities (`redis-cache`, `background-jobs`, `sentry`, `prometheus`, `opentelemetry` and `nginx`), Docker Compose, the Docker targets and npm.
  - The project name and folder are checked where the name is typed. The name is asked again, with a suggested slug, as soon as an answer brings in a rule it breaks (npm, Compose, Python, Kubernetes, Terraform).
  - After the last question the builder shows the plan (`workflow/plan.ts`, from a dry composition): the folder tree three levels deep, each module with one line on what it adds, what needs each module nobody asked for ("needed by Background jobs"), the commands that will run and the package manager with its pinned release. It then asks "Create this project?": create, "Change: <question>" for any answer, or stop ("Nothing was written.", exit code 130). A change keeps every later answer that is still valid. `--dry-run` prints the same plan.
- **Quick:** `quickConfig` produces recommended full-stack defaults (Next.js, Express, PostgreSQL, JWT auth) without introducing an unexpected capability or any deployment target.
- **Answer flags:** `applyAnswers` lays the flags over the builder's defaults for the chosen shape and architecture (Express with JWT; Django and Gin with JWT and the recommended capabilities; the deprecated `--type pro` keeps its 1.x defaults), and prints one line per deprecated flag. With `--quick` the flags override the quick defaults; with `--config` they override the file.
- **Config:** `readConfigFile` parses JSON and follows `extends` (team presets): the named files are read first and the file is laid over them, objects merging key by key and other values replaced, with cycles and missing files reported by name. A preset may leave out `schemaVersion` and `capabilities.resolved`, which are then filled in. A 1.x file (schema versions 1 to 3) is normalised to version 4 with a notice for each change ([Migration from 1.x](migration-from-1x.md)). An optional command-line project name overrides the file name, and is required when the file sets none. `installDependencies` and `initializeGit` in older files are ignored (with a notice when `false`): they are per-run choices, set by `--no-install` and `--no-git`. When the file's `praxisVersion` differs from the running CLI, a notice names `npx praxiflow@<version>` for an identical result. A `modules` list is provenance only: modules are always resolved again, and a notice says which modules were added or dropped when the recorded list differs.

Before any question, the run stops if the current folder already contains `praxis.config.json` and no `--out` was given, since the new project would be nested inside it. `--out <dir>` writes to a folder that must not exist yet; that is how a committed configuration is regenerated into a new folder.

Angular is TypeScript-only: with Angular chosen, JavaScript is shown disabled, and switching the framework to Angular from the plan asks the language again. A deployment or capability checklist may be submitted empty. Cancelling a question (Ctrl-C or Escape) prints one "Operation cancelled" line and exits with code 130, with nothing written. These paths are tested under a real pseudo-terminal in `cli/tests/workflow/prompts.pty.test.ts`: Enter through the recommended defaults (the project generates), back navigation from the plan, stopping at the plan, a failed install and Ctrl-C during an install. Every builder screen is snapshotted in `cli/tests/workflow/builderScreens.test.ts`, the plan in `plan.test.ts`, and the create command's output at a terminal and without one in `cli/tests/cli/createOutput.test.ts`.

## 3. Validation

Validation is strict:

- safe destination names, plus the rules of each place the name is written: npm package names for the Node parts; Docker Compose project names; Python package names for Django; Kubernetes and Terraform names (lowercase letters, digits and hyphens, starting with a letter, at most 40 characters) when those capabilities are selected. Errors suggest a slug that satisfies every target;
- exact known keys;
- shape- and architecture-specific presence/absence rules;
- supported framework, stack, platform, auth, capability and deployment values, and the capabilities a platform refuses (each with its reason); every unsupported value or unknown key lists all the valid ones, and names the nearest when it looks like a typo;
- valid UI style IDs; an earlier landing-page style is refused with the list of current ones; a template on a framework its `template.json` does not list is refused with the frameworks it ships for (`supportsUiTemplate` in `cli/src/ui/catalog.ts`, which reads the template's `manifest.json`);
- stack, capability and cloud consistency (Terraform needs a cloud; fine-grained permissions need JWT);
- `schemaVersion` 4, which Praxis writes; versions 1, 2 and 3 are still read and normalised to 4. Version 3 removed the 40 brand-named styles and the run-time flags;
- a combination this build cannot compose yet stops with exit code 2 (`not_available`) and the reason.

The resolver calls validation again, so programmatic callers cannot bypass the boundary.

## 4. Module resolution

Resolution produces order, not a set. `praxis.config.json` records the 2.0 module IDs in the spec's order (workspace → stack → database → auth → capabilities → infrastructure → foundation → frontend → design kit → deployment); the composer applies the template folders that serve them, with the frontend right after the workspace because the stack patches files the frontend writes. For a full-stack example (template folders, in composition order):

```text
base.workspace           (workspace.fullstack)
frontend.next
styling.tailwind-shadcn
ui.duck
server.express
auth.self-hosted         (auth.jwt)
cache.redis              (capability.redis-cache)
infra.compose
foundation.core
foundation.design        (the design and agent kit every frontend gets)
deployment.vercel
deployment.docker
```

Later modules may intentionally replace starter files or patch anchors introduced earlier. Changing order is therefore a behavior change.

A landing-page template (`ui.<id>`) composes right after `styling.tailwind-shadcn`. Its manifest has one overlay per target it ships for, selected by `framework` and `language`: the page and the thin wrapper for that framework (replacing the starter's page) the template's framework-free core and the shared kit copied into that framework's components folder (`core-ts/` or the committed `core-js/` transpile), plus `media.lock.json` and `scripts/fetch-media.mjs`, which `dev` and `build` then run first. Composing never downloads the media; the CLI runs the script once after its install step. Which frameworks those are is data, `"frameworks"` in its `template.json`, written into `manifest.json` by `build-design.mjs`; the resolver, validation, `praxiflow options`, the builder, the gallery, the configuration schema and the website's questionnaire all read it from there. See [Manifest composition system](manifest-system.md#template-modules-frameworks-as-data) and [Frontend architecture](standard-frontend-architecture.md#landing-page-templates).

For a Django or Gin backend, the order is stack → database → auth → capabilities → Compose → Kubernetes → shared Terraform → cloud Terraform → foundation.

## 5. Composition transaction

The composer rejects an existing destination, creates a sibling temporary directory, loads all selected manifests, and applies:

1. matching overlays in module order;
2. matching patches in module order;
3. merged package contributions;
4. merged environment keys, then the backend's keys listed in `.railway/railway.ts` and `render.yaml` when those targets are selected;
5. missing READMEs;
6. the install policy (`overrides`, `allowBuilds`) written for the chosen package manager at the install root, the `packageManager` pin with `engines` (and, for npm, `.npmrc` with `engine-strict=true`), and the README's "Dependencies" section;
7. the frontend `DESIGN.md` and a root `.gitattributes` (`* text=auto eol=lf`);
8. `praxis.config.json`, the intent record the generator passes in as the composer's `record` option: `schemaVersion: 4`, the `praxisVersion` that wrote it, the choices (with `packageManagerVersion`, the pinned release), no run-time flags, and `modules`, the resolved module list in composition order;
9. the generator's `beforePublish` step (`finishStaging` in `cli/src/generator/generate.ts`), which renders the agent files (below) and then writes `praxis.fingerprints.json`, the SHA-256 of every staged file but the record and itself, and records that file's digest in `praxis.config.json` as `fingerprints`. `praxiflow doctor` and `diff` use it to tell a project's edits from template changes in later versions.

It then sets the staging directory to mode `755` and renames it to the final destination. The rules each step enforces (conflicts, ambiguous anchors, binary detection, executable bits, dotfile renames, unselected scopes) are listed in [Manifest composition system](manifest-system.md). On any error, staging is recursively removed, and Ctrl-C, `SIGTERM` or `SIGHUP` during composition removes it before the process exits (with 130, 143 or 129). Because the temporary directory is beside the destination, the rename remains on the same filesystem and is atomic under normal filesystem semantics. Before the rename, the generator's `beforePublish` step renders `AGENTS.md`, `ARCHITECTURE.md` and `CLAUDE.md` (from the staged files and manifests in a frontend-only project, from `praxis.architecture.json` when there is a backend), then links them from the root README with the command that regenerates the project with the same version. The intent record (with a `$schema` reference to the JSON Schema shipped in the package for that version; `praxiflow schema` prints it), the agent files and the fingerprints are therefore part of the atomic step; a failure there removes staging like any other. See [Agent files in generated projects](extending-generated-projects.md#agent-files-in-generated-projects).

The same manifests serve existing projects: `planProject` lists what each selected module contributes without composing, and `applyContributions` applies part of a plan to a folder that already holds a project with these rules. `praxiflow add`, `doctor` and `diff` are built on them; see [After day one](extending-generated-projects.md#after-day-one-add-doctor-diff-and-client).

`--dry-run` stops before this step: it composes into a private folder under the system temporary directory, lists the files, removes the folder and reports the destination, modules, files, the commands that would run and the next steps. Nothing is written at the destination.

## 6. Post-generation operations

Dependency installation and Git initialization occur after composition. The Node parts (frontends, Express, Convex, Supabase's tooling) use the selected JavaScript package manager. Django uses PDM (`pdm install`, which writes `pdm.lock`) and Gin Go modules (`go mod tidy`, which writes `go.sum`); their Dockerfiles install only from those lockfiles and stop without them. Server backends also get `.checkov.yaml` (written with the agent files, inside the staging folder) for the generated CI's Checkov step. Before composing, the generator checks that each tool it will run (the package manager, `pdm`, `go`, `git`) is on `PATH`; if one is missing nothing is written, and the error says where to get it and which flag skips the step. It also reads the package manager's `--version` when the tool is on `PATH` (with `--no-install` too) and pins that release in `package.json`, unless `praxis.config.json` already records one; without a usable version it pins the default kept in `cli/src/composer/packageManagers.ts`. If an install or `git init` fails, the composed project is kept and the error prints the command that failed and the commands to finish, for example `cd my-app && pdm install && git init`. When the destination is inside an existing Git repository, `git init` is skipped with a notice so no nested repository is created.

### What the terminal shows

`runCreate` reports each step through `GenerateOptions.progress`: composing (which starts only after the tool checks pass, so a missing tool is reported before any spinner), then each command. At a terminal every step has its own spinner, which shows the time spent after a second and the latest line the tool printed, cut to the terminal width; it ends as `◇  Installed dependencies (npm install)  18.2s` or `■  npm install failed  after 3.1s`. There the install and `git init` output is captured (`captureOutput`) rather than drawn over the spinner, with stdin closed and Corepack's download prompt off; the last 40 lines are kept on the `PostGenerateError`, and the last 15 are shown when the command fails. Plain output, `--json` (stderr) and the MCP server keep the tools' output as before.

After the last step the run ends with `<name> is ready (<time>)`, then, below the frame so that they copy without border characters, the next steps (the commands of `--json`'s `nextSteps` plus the local services to start; for a server backend: copy `.env.example`, start PostgreSQL and the selected services with `docker compose up -d --wait`, set the secrets and run `migrate`; for a serverless one: copy the platform's env file and run `dev`), where to read more, and, after the interactive builder, the same project as answer flags, wrapped into shell lines with `\`. Ctrl-C during an install or `git init` keeps the project and prints the command that finishes it, with exit code 130.

## Failure table

| Failure | Result |
| --- | --- |
| Invalid arguments/config | No destination or staging directory |
| Interactive builder without a terminal | Non-interactive usage printed; exit code 2 |
| Required tool missing from `PATH` | Nothing composed; the error names the tool and the skip flag, and repeats the command line with that flag |
| Run inside a generated project without `--out` | Rejected before any question |
| Ctrl-C at a question | One "Operation cancelled" line; exit code 130; nothing written |
| "No, stop here" at "Create this project?" | "Nothing was written."; exit code 130 |
| Ctrl-C during install or `git init` | Composed destination kept; the step is marked stopped and the command to finish is printed; exit code 130 |
| Ctrl-C during composition | Staging removed; destination absent; exit code 130 (the interactive spinner leaves the terminal in normal mode so the signal reaches the cleanup) |
| Missing/invalid manifest | Staging removed; destination absent |
| Overlay escapes module/output root | Staging removed; destination absent |
| Patch anchor missing/ambiguous | Staging removed; destination absent |
| Package or environment conflict, unparsable `package.json` | Staging removed; destination absent |
| Existing destination | Rejected without modification |
| Dependency installation fails | Composed destination kept; error names the command and how to finish, from the current folder; at a terminal, the tool's last 15 lines are shown |
| Git initialization fails | Composed destination kept; error names the command and how to finish |
| Destination inside a Git repository | `git init` skipped with a notice |

