# Troubleshooting

The messages Praxis prints, what causes them and what to do. Errors name the fix where they can, so read the whole message first. Paths and names below are examples.

## Where to start

Inside a project, these four commands describe most problems:

```bash
npx praxiflow            # status, and the command to run next
npx praxiflow doctor     # drift from what Praxis wrote, and known defects
npx praxiflow verify     # static checks, tests and the running stack
npx praxiflow diff       # what you changed since generation
```

The exit code tells the kind of failure: 1 problems found, 2 usage, 3 a missing tool, 4 a conflict with nothing written, 5 install or `git init` failed with the project kept, 130 interrupted. See [exit codes](cli-commands.md#exit-codes). With `--json`, the error has a `code` and, for a wrong value, the `validValues`.

## Running the CLI

### `The interactive builder needs a terminal, and none is attached.`

You are in CI, a pipe or an agent, or `CI` or `TERM=dumb` is set. Pass `--quick`, answer flags or `--config`, with a project name:

```bash
npx praxiflow my-app --quick
```

### `--quick needs a project name when no terminal is attached`

The same cause. Give the name as the first argument.

### `Unknown option "--stak". Did you mean "--stack"?`

A mistyped flag. `praxiflow --help` and `praxiflow <command> --help` list the flags. A mistyped command (`doctr`) is taken as a project name, and the message suggests the command.

### `--type value is unsupported: "banana". Valid values: fullstack, backend, frontend`

Use one of the listed values. `praxiflow options` lists them for every question.

### `--stack applies to fullstack, backend projects, and this project is frontend.`

A flag that does not fit the project. Remove it, or change `--type` or `--architecture` as the message says.

## Choices Praxis refuses

All of these exit 2 and write nothing.

| Message starts with | What to do |
| --- | --- |
| `Angular templates require TypeScript` | Use `--language typescript`. |
| `--database mongo: MongoDB is no longer offered` | Use PostgreSQL, or `--architecture serverless --platform convex` for documents. |
| `vercel requires a frontend project` | `vercel` and `netlify` host a frontend. Change `--deploy` or add `--type fullstack`. |
| `--deploy railway needs Node beside a Django backend` | Use `render` or `docker`, or a full-stack project. |
| `Terraform needs a cloud` or `... needs Terraform, which needs a cloud` | Add `--cloud aws`, `azure` or `gcp`. |
| `Clerk includes social sign-in` | Drop `--auth-options social`, and enable the providers in Clerk. |
| `redis-cache is platform-managed on a serverless backend` | Drop the capability; the platform provides it. The same applies to the other managed ones. |
| `auth.clerk (on django) is not available yet in this build` | On Django and Gin use `--auth jwt` or `--auth none`. |
| `deployment.docker (on convex) is not available yet in this build` | Deploy the frontend with `vercel` or `netlify`. |
| `Clerk on Convex is wired through ConvexProviderWithClerk` | Use `--framework next` or `vite`, or `--auth platform`. |
| `--package-manager applies to the Node parts of a project` | A Django or Gin backend on its own takes no package manager. |
| `project name "My_App.v2" cannot be used` | Use the name the message suggests. See [project names](configuration.md#project-names). |

## Destination and configuration files

### `destination my-app already exists` or `A folder named my-app already exists here`

Praxis never writes into an existing folder. Pick another name, or pass `--out <new folder>`.

### `This folder is already a Praxis project (it has praxis.config.json)`

The new project would be nested inside another. Run from the parent folder or pass `--out`. This also happens when you save your own configuration as `praxis.config.json` in the current folder: give it another name, such as `shop.json`.

### `Unable to load configuration <file>: ...`

The rest of the message is the cause:

| Cause | What to do |
| --- | --- |
| `cannot read <path>: file not found` | Check the path. `extends` paths are relative to the file that names them. |
| `<file> is not valid JSON` | Fix the syntax. Comments and trailing commas are not allowed. |
| `"extends" forms a cycle` | Remove the loop. |
| `unknown backend configuration key "cache"` | Use one of the keys the message lists. |
| `packageManager is required for the Node parts of this project` | Add `"packageManager"`. |
| `jwt-auth is chosen through the authentication question` | Set `backend.auth.provider` instead of listing the capability. |
| `the file sets no "name" (a team preset)` | Give the name on the command line. |
| `schemaVersion must be 4; ... written by a newer Praxis` | Run it with that version: `npx praxiflow@<praxisVersion>`. |

See the [configuration reference](configuration.md).

## Tools and installs

### `Nothing was generated because required tools are missing from PATH`

Praxis checks every tool it would run before writing. Install the ones listed, or create the project now with the flag the message gives (`--no-install`, `--no-git`) and run that step later. Exit code 3.

### `Praxis projects use Yarn 1 (classic), but "yarn --version" reports 4.x`

Install Yarn 1 (`npm install --global yarn@1`), choose another package manager with `--pm`, or pass `--no-install` and install later with Yarn 1.

### `The project was generated and kept in my-app. To finish setting it up, run:`

The install or `git init` failed (exit code 5). Fix what the tool reported, then run the printed command. Do not create the project again. Ctrl-C during an install also keeps the project and prints the command.

### npm refuses to install with `EBADENGINE`

A project that uses npm pins that npm major in `package.json` (`engines.npm`), and its `.npmrc` makes npm enforce it. Install with that major of npm.

### `Skipped git init: ... is inside the Git repository at ...`

Not an error: the project is already under that repository.

## The template gallery and media

| Message | What to do |
| --- | --- |
| `Could not open a browser. Open this address yourself: ...` | Open the printed address. Press Enter in the terminal to choose there instead. |
| `Landing page media: N of M files not downloaded (...)` | The page shows stills. With a network, run `node scripts/fetch-media.mjs` in the frontend. |
| `[media-missing]` in `doctor` | The same: run the script, or `npm run dev`, which runs it. |

`PRAXIS_MEDIA_BASE` points at a mirror; see [environment variables](configuration.md#environment-variables).

## Commands inside a project

### `No praxis.config.json found in <folder> or the folders above it.`

Run the command inside the generated project, or pass `--project <dir>` (`doctor` and `diff` also take the folder as an argument). The search stops at a Git repository's root. `doctor` reports this as a finding (`config-missing`) and exits 1; the other commands exit 2.

### `<folder> has no praxis.architecture.json.`

`sync` and `explain` need the record, which only projects with a backend have. A frontend-only project or a 1.x project is checked with `doctor`.

### `... was written by Praxis 9.0.0, newer than this Praxis`

Use the version that wrote the project, or a later one: `npx praxiflow@9.0.0 upgrade`.

### `Unknown module "x" for this fullstack project.`

Run `npx praxiflow add` with no module to list what this project can take.

### `praxiflow add job needs the background-jobs capability`

Add it first, then run the generator again:

```bash
npx praxiflow add background-jobs
```

The message also says that `add` cannot do this; it can. The same applies to `scheduled-jobs` for `--schedule`.

### `There is no module todos in backend/src/modules`

Create it with `praxiflow add resource todos`.

### `The job generator wires into ... (@praxis:exports), which is not there.`

`add job` and `add endpoint` write at `@praxis:` comments. Restore the comment (`praxiflow diff` shows the original). A module written by hand, or `auth`, does not have the ones `add endpoint` needs: add the route by hand.

### `The resource generator writes its migration with the project's Prisma CLI ... which is not installed`

Install the project's dependencies (`npm install`), then run it again. Exit code 3.

### `... already exists, so nothing was written (generators never overwrite).`

Choose another name, or remove what is there first. Exit code 4. `praxiflow add` also stops with exit 4 when a module conflicts with your edits or an anchor is missing or duplicated.

## `verify` and `doctor`

### `praxiflow verify did not run: required tools are missing from PATH`

Install the listed tools and start Docker if the message says its daemon is not running. Without Docker, `verify --fast` can use your own database:

```bash
PRAXIS_VERIFY_DATABASE_URL=postgresql://app:app@localhost:5432/app_test npx praxiflow verify --fast
```

Use a database you can lose: the tests write to it.

### `verify/dependencies-missing`

There is no `node_modules`. Run the install the finding names, then commit the lockfile. The steps marked `skipped` run once it passes.

### `doctor` reports `file-missing`, or a status of `doctor: 1 error`

A file a module needs is gone. `praxiflow diff` shows what it held. Restore it, or pass `--ignore <pattern>` if you removed it on purpose.

### `agent-files-stale`

The feature folders and the agent files disagree. Run `npx praxiflow sync`. An `agent-files-edited` note means you edited one yourself; `sync --force` overwrites it.

### `upgrade-available` or `version-older`

Your Praxis writes some files differently from the one that made the project. Preview with `npx praxiflow upgrade --dry-run`. See [upgrade](cli-commands.md#praxiflow-upgrade).

## Still stuck

Open an issue at https://github.com/sidhxntt/Praxis/issues with the command, the whole message and `praxiflow --version`. Remove secrets first.
