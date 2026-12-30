# Adopt: one part per stack

Status: Interface built 2026-12-30, with Express behind it. The brief for the five stacks that follow: Supabase, Express with a frontend, Convex, Gin, Django. Extends [Adopt an existing project](2026-12-29-adopt-existing-project.md) and [Adopt a backend in a folder](2026-12-29-adopt-backend-in-a-folder.md). Paths are under `cli/src/adopt/` unless they start with `cli/` or `docs/`.

The interface is `stack.ts`; its comments are the contract, and this file does not repeat them. `stacks/express/` is the example. `cli/tests/adopt/stacks.test.ts` adds a small stack for Go through the interface and takes it through the first stages.

## Adding a stack

1. `stacks/<id>/entry.ts`: a `StackEntry`, the light part every command loads. It imports types only.
2. `stacks/<id>/index.ts`: an `AdoptStack`, with its other files beside it.
3. One line in `stacks/index.ts`, **directly under your stack's heading there**. Five branches that do this merge without a conflict (tried with `git merge-file`).
4. `cli/tests/adopt/stacks/<id>/`: tests, `fixtures/`, `handAdopted.ts`, an `e2e.test.ts` that runs with `PRAXIS_ADOPT_E2E=1`, and `budget.json`: `{ "packed": bytes, "unpacked": bytes, "entries": files, "reason": "..." }`, which `cli/tests/package.test.ts` adds to its own budgets. `repository({}, { fixture })` of `cli/tests/adopt/helpers.ts` makes a committed repository from a fixture.

The registry then names the stack in the help, the MCP tool, `doctor`, the refusals and the output schema. Two generated files change, and are written again after each merge instead of merged:

```bash
npm run build:cli
node cli/dist/index.js schema --output adopt > cli/schema/adopt.schema.json
cd cli && npx vitest run tests/cli/commandOutput.test.ts --update
```

## Who has what

| Shared: a stack does not change it | What it does |
| --- | --- |
| `adopt.ts` | the command, going from stage to stage, writing all files or none, the text output |
| `detect.ts`, `registry.ts` | which stack a repository is; refusing the others by name |
| `stages.ts` | `praxis.adoption.json`, the checks every stage has |
| `handover.ts` | the records, the decision record, the reference folder, `verify` on the copy |
| `logic.ts`, `functions.ts` | comparing functions; finding the files of the start commit and of now |

| Helpers: a stack calls what fits | For |
| --- | --- |
| `repository.ts` | Git, `Project`, `readAlso` (files other than those read by default, such as `.go`), `below`, `changedFiles` (old migrations), `writtenAddresses`, `committedSecrets`, `projectName` |
| `folder.ts` | `folderBlockers`, `deploymentFiles`, `excludedCi`, the files and steps for the repository's root |
| `foundation.ts` | `composeServed`, `planFiles`, `postgresImageOf` |
| `behaviour.ts` | `proveBehaviour`: runs the tests twice, records, compares, tries wrong answers. A stack gives a `Host`, which brings the application up |
| `answers.ts`, `routes.ts` | the shape of HTTP answers by route; routes are written as in Express: `/orders/:id`, `/files/*path` |
| `sandbox.ts` | `withWorkspace` (folder, copy, clean-up on Ctrl-C), `withSandbox` (that and PostgreSQL), `withApplication`, `projectEnvironment` |
| `server.ts` | one HTTP server with PostgreSQL: `ServerDetected`, `serverState`, `newState`, `withServer`, `runServer`, `startFindings`, `apiPrefixFor`, `featuresByPath` |
| `node.ts` | `package.json`: lockfiles, workspaces, versions, `environmentNames`, `withPackages`, `changedCommands` |
| `logicTypescript.ts` | the reader for TypeScript |
| `steps.ts` | steps with the same words everywhere, `LOGIC_RULE`, `coveredFindings` |

A stack may import helpers and another stack's functions, never `adopt.ts`, `detect.ts`, `stages.ts`, `handover.ts` or `registry.ts`; nothing shared imports a stack (checked in `stacks.test.ts`). When a helper does not fit, write your own in your folder. When the interface does not fit, change it in a pull request of its own first, not inside a stack's branch.

### The state and the output

`praxis.adoption.json` is `COMMON_STATE` and the stack's own fields, at one level, in one strict zod object (`AdoptStack.state`). `config` says which stack it is, through `StackEntry.adopts`, so there is no second field that could disagree. An unknown field, a wrong value and a configuration of no known stack are each named in the error.

`detected` in `--json` is described per stack by `StackEntry.detected`. Express's has no name of its own, because its shape was published first; every other one has a required `"stack": { "const": "<id>" }`, so exactly one schema matches. Every other field of the document is common: use it with the meaning it has, and leave it empty where a stack has nothing for it. A new field elsewhere is optional and never renames one.

## Rules

They hold for every stack. (C): a check stops the stage. (R): the report shows it and a person decides. (G): guidance in the steps, which nothing checks.

1. Moving and splitting files is fine; changing business logic is not: conditions, calculations, queries, messages, access policies, grants, database functions, Supabase's `verify_jwt`. Functions: (R), `compare`. What a stack can compare exactly, such as the policies and grants of a database, is (C) in `run` or `inspect`.
2. A suspected bug or an unsafe policy is reported to the person, never fixed (G; first step of stage 3, `ruleStep`). Access rules and migrations the project had before the adoption are accepted as they were: Praxis's checks report them as notes, never as errors, and hold only what is new or changed to its rules. No step ever asks for the edit.
3. The same URLs or function paths, fields, types and headers (C, `proveBehaviour`). A change the person wants goes under `accepted` with a reason, and into the decision record (C, `accepted-undecided`).
4. A behaviour test does not change once it passed on the old code (C, `behaviour-changed`).
5. An old migration never changes; new ones come after the last (C, `frozen`).
6. The same start command, port and variables (C, `start-changed`; other scripts are listed, R).
7. The project's own limits, CORS, timeouts and error format stay. What tests see is (C); timeouts are (G). The decision record lists them under "Kept as it was".
8. Every rule a step states has a check, or the step or this list says it is guidance.
9. Every finding names the rule (`adopt/<rule>`), the file where there is one, and the fix.
10. Praxis never overwrites a file of the project (C, `assertNew`; the package list gets missing packages, nothing in it changes), never commits, never reads a `.env` file, and never touches a database, project or deployment it did not start. A stack's functions write nothing in the project; the command does. Every command of the project runs in a copy, with `projectEnvironment` and no credentials of the caller.
11. A service is started under a name and on ports of its own, and removed when the run ends or is interrupted (`onInterrupt`).

## The five stacks

Each was read against the interface; none is built. "Decided" is settled. "Awkward" is what its builder decides first, with the reason in the pull request.

### Supabase (`supabase`)

- **Reading:** `claims`: `supabase/config.toml`. `detected`: CLI and `supabase-js` versions, `functions` with their `verify_jwt`, `migrations`, `environment` from `supabase/.env.example` and `Deno.env.get`. `propose`: `architecture: "serverless"`, `platform: "supabase"`, `auth.provider: "platform"`.
- **State:** `functions`, `routes` (`/functions/v1/<name>`, and `/rest/v1/<table>` where the tests ask), `environment`.
- **`run`:** `withWorkspace`; the copy gets its own `project_id` and free ports from `rewriteConfigToml`, `portSettings` and `freePorts` of `cli/src/verify/supabase.ts`; `supabase start --workdir`, `functions serve` with an env file of test values, Deno tests, `supabase test db`. `proveBehaviour` with the API gateway as the host, `again` is `supabase db reset` on that copy, and `test` adds the local keys to the tests' environment.
- **The whole database** (tables, columns, constraints, indexes, policies, grants, functions, triggers, buckets, publications) is read from the catalogs after the migrations, recorded in the same `praxis.adoption.answers.json`, and compared exactly in every later stage. Only what Praxis's own migration adds may be new.
- **`frozen`:** `changedFiles(…, ["supabase/migrations"])`. **`compare`:** `readTypescript`; `isCode` leaves out `*_test.ts`.
- **Decided:** old access rules never block. `praxis.architecture.json` of an adopted project gets an optional field that says what was there on day one: the last old migration, and each old function with its `verify_jwt`. `doctor --architecture` and `verify` give the findings about those (`supabase-migration-header`, `supabase-rls`, `supabase-verify-jwt` and their like) as notes, and as errors for later migrations, for new functions, and for an old function whose `verify_jwt` changed. Records without the field behave as today. The report and the decision record list what looks unsafe, for the person.
- **Decided:** Praxis's own foundation migration is not added: it creates a `private` schema and revokes rights on it, which could break a project that uses that name. The database after the adoption is exactly the database before it. The capabilities that need that migration say so when they are added later.
- **Decided:** a function's folder name is its public URL. It never changes, hyphens included; what Praxis derives from it (feature names, records) adapts.
- **Awkward:** there may be no `package.json`: Praxis's is then a file of stage 3. The project may have its own `deno.json` at the root and one per function, its own CI and a Makefile.
- **Built** (2026-12-30), where it differs from the above or adds to it:
  - The field is `adopted: { lastMigration, functions: { <name>: { verifyJwt } } }`, in the state from the start and in the record from stage 4.
  - An adoption adds no migration at all, so any new one is a finding (`adopt/migration-added`), and `config.toml` is compared setting by setting (`adopt/verify-jwt-changed`, `adopt/config-changed`, `adopt/function-gone`, `adopt/function-added`). What came from the main branch meanwhile is accepted by name, with `"route": "database"`.
  - The stack is a second copy, whose files name neither the live project nor a stack that is running: old migrations hold webhooks and jobs that would call it. It is removed before `then` is called, because `verify` starts one of its own.
  - Stage 1 records the version of the CLI. Later stages run the same one, from npm when need be: another version brings other versions of Auth, Storage and the Data API.
  - Behaviour tests send what they test to `BASE_URL`, and make users and data at `SUPABASE_URL`, which is not recorded. Without that, every sign-in would be a route of the project.
  - Text that may hold a key (function bodies, triggers, views, jobs) is in the record as a hash.
  - The comparison of the functions also says which of them reach the database with another key than before, because `_shared/clients.ts` is Praxis's own code and would not show.
  - `ci.yml` is always on the exclude list: its last job deploys.
- **After the first adoption of a real project** (2026-12-30):
  - A migration, a function or a setting that comes from the main branch during the adoption is accepted by name (`migration <file>`, `function <name>`, `setting <key>`, all with `"route": "database"`) and becomes part of `adopted`. `adopt/adopted-changed` says what to write there, and stops any other change of it.
  - Stage 3 also stops for what only showed later, or never: files Git ignores (`adopt/ignored-file`), a command or a script that names a function's file where it was (`adopt/old-path`), a `deno test` at the root that generated tests would break (`adopt/root-imports`), and a frozen lockfile without what they import (`adopt/generators`).
  - Scripts that search the functions' code for `Deno.env` are in `detected.codeSearches`, and a step names them (G).
  - The list of code to read leaves out names of variables that another file of the same function reads now, and follows imports when it says which key a function uses.

### Express with a frontend (`express-web`)

- **Reading:** `priority` below Express's, so it is asked first. `claims`: Express and a frontend in one package, or in two packages of one project (`web/`, `frontend/`, `client/`). It must say no to a repository root whose folders belong to several people's projects: `adopt --project server` keeps adopting the backend alone. `adopts`: `shape: "fullstack"` with `stack: "express"`; its `name` is `Express` too, so the lists of stacks do not change.
- **From Express, by import:** `detectExpress` on a `Project` made with `below(files, "server/")`, dropping its blockers `frontend-present`, `several-applications` and `workspace`; `expressCommands`, `inspectExpress`, `movedLogic`, `anchorFindings`, `generateAll`, `matchingAsBefore`, `KEPT` and the steps. They take the backend's folder as `root`. `withServer(…, { folder })` runs their commands in that folder of the copy, while the behaviour tests stay at the project's root.
- **Its own:** the frontend's framework, build and checks as `ProjectStep`s after the backend's; `state` is `serverState.extend({ frontend: … })`.
- **`frozen`:** the last argument of `changedFiles`, because `server/prisma/migrations` becomes `backend/prisma/migrations`.
- **Decided:** the frontend's code, look and routes are not touched. A layout that works stays: folders are renamed only where Praxis's commands cannot do without it.
- **Awkward:** `planFoundation` reads a template tree with the backend at its root: take `below(tree, "backend/")` and put the prefix back. The generated layout has one lockfile and workspaces at the root, so installs, the Docker build and the host's start command change place. Screens have no tests that could prove them: compare the list of pages and the build, and say so in the decision record.

### Convex (`convex`)

- **Reading:** `claims`: the `convex` package or `convex/*.ts`. `detected`: versions, `functions` by path with their kind and visibility, HTTP routes, crons, declared variables. `propose`: `platform: "convex"`, `auth.provider: "platform"`; with a frontend that stays as it is, shape `backend`.
- **`run`:** `withWorkspace`; a local or self-hosted backend with `CONVEX_AGENT_MODE=anonymous` and every deployment variable removed, as `convexRuntimeStep` in `cli/src/verify/steps/convex.ts` does. `proveBehaviour` with functions as routes: Convex's HTTP API takes a function by path (`POST /api/run/<file>/<function>`), so the recorder, the record and the comparison work unchanged. `again` is a new backend.
- **`frozen`:** none; instead compare `convex/schema.ts` in `inspect`: every table, field and index is still there. **`compare`:** `readTypescript`, with `route` set to the function's path in `connect`.
- **Decided:** the public path of a function never changes: clients outside the repository call it. The project's own function builders (`authedQuery`, made with `customQuery`) and its own sign-in stay; `detect` recognises functions made with them.
- **Awkward:** a function's path is its file, so moving `convex/messages.ts` to `convex/messages/queries.ts` renames `messages:list` for every client. Either the old file stays and exports the moved functions under their old names, with a place in Praxis's layer rules, or the file keeps its place and only its body moves to the feature's inner layers. Choose the one that leaves each function public once. Confirm on the pinned version that the HTTP API takes that path, and which status a failing function gives. Subscriptions are not tested: that is (G).

### Gin (`gin`)

- **Reading:** `readAlso(project, /\.go$/)`; `claims`: Gin in `go.mod`. `ServerDetected` and `serverState` fit as they are; `packageManager` is `go`. Routes with groups and handlers by import are its own reader. `manifest`: `go.mod`.
- **`run`:** `withServer(job, image, use, { query: "?sslmode=disable" })` for drivers that ask for TLS by default, then `runServer` with `go build`, `go test` and the project's migration tool as `ProjectStep`s. `formatter` is `null`: `gofmt` does not touch `.mjs`.
- **`compare`:** a reader for Go. `CodeUnit.imports` are resolved as relative paths, so turn `module/internal/users` into the path from the file.
- **Awkward:** the template's code imports `example.com/<name>/internal/…`; what `plan` and `reference.adjust` give must have the project's module path, and `doctor` then sees those files as edited. Praxis's migrator keeps its own `schema_versions` table and would apply the whole history again on a live database, so it is **decided** that the project keeps its own tool and table (golang-migrate and goose at least; others are refused by name), and Praxis's migration, and the ones `add` writes later, are in that tool's format.

### Django (`django`)

- **Reading:** `claims`: `manage.py`, or Django in a dependency file. `ServerDetected` and `serverState` fit; `packageManager` is `pdm`, `uv`, `poetry` or `pip`, from the lockfile, and `manifest` the file it reads. Routes come from `urls.py` and routers; write `<int:pk>` as `:pk`.
- **`run`:** `runServer` with the install, `manage.py check`, `manage.py migrate --noinput` and the tests as `ProjectStep`s. `withSandbox` sets `DATABASE_URL` and the separate `DB_*` and `POSTGRES_*` variables.
- **`frozen`:** `changedFiles(…, [":(glob)**/migrations/*.py"], true)`: an app may move, its migrations may not change. `inspect`: `makemigrations --check` in the copy finds nothing, so no table changes its name.
- **`compare`:** a reader for Python, with imports as relative paths, as for Go.
- **Awkward:** an app that moves keeps its `label` in its `AppConfig`, or its tables and the recorded migration names change. `verify` runs `pdm` (`cli/src/verify/commands.ts`), so support for the project's own tool comes with this stack: `uv` at least, others are refused by name. **Decided:** a project keeps its package tool. Settings modules and `DJANGO_SETTINGS_MODULE` are a start command: rule 6.

## When the branches are merged

A stack's branch leaves these files alone and puts its text for them in the pull request; whoever merges adds it: `cli/CHANGELOG.md`, `docs/cli-commands.md` (the section on `adopt`), `docs/limits-and-disclaimers.md`, `docs/using-with-agents.md`, `docs/repository-map.md`, `README.md`, `cli/README.md` and `plugin/skills/praxiflow/SKILL.md`. After every merge: the two generated files above, `npm run docs:check`, all of `cli/tests/adopt`, and one end-to-end adoption of Express.
