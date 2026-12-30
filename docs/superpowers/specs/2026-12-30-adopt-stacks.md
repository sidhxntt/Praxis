# Adopt: one part per stack

Status: Built 2026-12-30 and released in 2.8.0. The interface, and the brief of the five stacks behind it beside Express: Supabase, Express with a frontend, Convex, Gin, Django. Extends [Adopt an existing project](2026-12-29-adopt-existing-project.md) and [Adopt a backend in a folder](2026-12-29-adopt-backend-in-a-folder.md). Paths are under `cli/src/adopt/` unless they start with `cli/` or `docs/`.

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
3. The same URLs or function paths, fields, types and headers (C, `proveBehaviour`). It sees a header that is gone, not a new one, so a stack's reference must not add any. A change the person wants goes under `accepted` with a reason, and into the decision record (C, `accepted-undecided`).
4. A behaviour test does not change once it passed on the old code (C, `behaviour-changed`).
5. An old migration never changes; new ones come after the last (C, `frozen`).
6. The same start command, port and variables (C, `start-changed`; every other script that changed is listed, R).
7. The project's own limits, CORS, timeouts and error format stay. What tests see is (C); timeouts are (G), and for Express (R): `stacks/express/settings.ts` lists the limits that came with Praxis's own files, on the database, the HTTP server and the start. The decision record lists them under "Kept as it was".
8. Every rule a step states has a check, or the step or this list says it is guidance.
9. Every finding names the rule (`adopt/<rule>`), the file where there is one, and the fix.
10. Praxis never overwrites a file of the project (C, `assertNew`; the package list gets missing packages, nothing in it changes), never commits, never reads a `.env` file, and never touches a database, project or deployment it did not start. A stack's functions write nothing in the project; the command does. Every command of the project runs in a copy, with `projectEnvironment` and no credentials of the caller.
11. A service is started under a name and on ports of its own, and removed when the run ends or is interrupted (`onInterrupt`).

## The five stacks

Each was read against the interface before it was built; under **Built** is what differs. "Decided" is settled. "Awkward" is what its builder decides first, with the reason in the pull request.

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

Built 2026-12-30, in `stacks/express-web/`. What it decided, with the reasons:

- **Which repositories it takes by itself:** one package with Express, which its code imports, and a frontend; two folders whose root holds no other project; two folders that a workspace at the root lists. It says no to a root that also holds other projects, such as a phone app: whether the two belong together is a person's decision. `adopt --check` then notes how to ask: `--config` with `shape: "fullstack"`, whose text it gives. The other folders stay as they are, and `adopt --project server` adopts the backend alone as before. For this, `claims` got a second argument, `asked`, and a stack may have `offer`, the note.
- **The folders become `backend/` and `frontend/`,** in stage 3 and in a commit of their own. `verify`, `doctor`, the generators, the record and the agent files look there and nowhere else. Every other folder stays. The steps name the files that say the old names, and have the person collect the settings of hosts, which adopt cannot see.
- **Lockfiles stay where they are.** The generated layout has one lockfile at the root. Joining two would resolve every version again and change how each image is built, which no rule asks for. So `verify` and `add` learned that `backend/` and `frontend/` may be installed apart (`installFolders`), and the reference folder has the Dockerfile and the CI of a backend that is installed by itself. A workspace stays one. One package becomes a workspace with the lockfile it has, and its root keeps the scripts a host runs.
- **Compose is at the root,** because `add` and `doctor` read and extend it there. The step gives it the name of the old folder, so nobody's development data is left behind.
- **The frontend is proved four ways (C).** Each file is what it was in Git, but for the paths it imports by; the pages and the requests found by reading the code are the same; and its build writes the same files. Stage 1 builds twice, the second time in a folder of another name, and compares later builds by what was equal. The build gets the frontend's own test values and none of the backend's: a `NODE_ENV` meant for the API builds another site. What the person wants changed goes under `frontend.accepted`, by file, page, request or `build`, with the reason, and into the decision record. Screens are not tested, and the record says so.
- **What only a frontend written by Praxis has is on the exclude list:** the design kit, the typed client and its end-to-end check. The agent files do not name them then (`hasDesignKit`).
- **The database:** an old migration keeps its folder's name and its bytes, a new one comes after the last (`migration-order`), and no model of the old schema changes without a migration (`schema-changed`). A new migration that is not Praxis's is on the list of code to read, because the adoption needs none.
- **Pages the API serves** are answers like any other: they are routes in `praxis.adoption.json`, and `GET /` is listed when the code serves the frontend's files without a route.
- **Refused by name:** other frontends (Nuxt, Svelte, Create React App), two package managers, a `backend/` or `frontend/` that holds something else, more packages in the workspace, several backends or frontends, and an Express application at the root with its frontend in a folder below: the backend gets a folder first.

### Convex (`convex`)

- **Reading:** `claims`: the `convex` package or `convex/*.ts`. `detected`: versions, `functions` by path with their kind and visibility, HTTP routes, crons, declared variables. `propose`: `platform: "convex"`, `auth.provider: "platform"`; with a frontend that stays as it is, shape `backend`.
- **`run`:** `withWorkspace`; a local or self-hosted backend with `CONVEX_AGENT_MODE=anonymous` and every deployment variable removed, as `convexRuntimeStep` in `cli/src/verify/steps/convex.ts` does. `proveBehaviour` with functions as routes: Convex's HTTP API takes a function by path (`POST /api/run/<file>/<function>`), so the recorder, the record and the comparison work unchanged. `again` is a new backend.
- **`frozen`:** none; instead compare `convex/schema.ts` in `inspect`: every table, field and index is still there. **`compare`:** `readTypescript`, with `route` set to the function's path in `connect`.
- **Decided:** the public path of a function never changes: clients outside the repository call it. The project's own function builders (`authedQuery`, made with `customQuery`) and its own sign-in stay; `detect` recognises functions made with them.
- **Awkward:** a function's path is its file, so moving `convex/messages.ts` to `convex/messages/queries.ts` renames `messages:list` for every client. Either the old file stays and exports the moved functions under their old names, with a place in Praxis's layer rules, or the file keeps its place and only its body moves to the feature's inner layers. Choose the one that leaves each function public once. Confirm on the pinned version that the HTTP API takes that path, and which status a failing function gives. Subscriptions are not tested: that is (G).
- **Built** (2026-12-30, `stacks/convex/`), and what differs from the above:
  - **The file keeps its place and its body moves.** An export from the old file would make each function public twice, because Convex serves every file. Internal functions keep their paths too: a scheduled call that waits in a live database names its function by path. The record lists the old functions with their builders under `adopted`, which has a form of its own on each platform (`AdoptedOn` in `cli/src/foundation/types.ts`); their files are a layer of their own (`paths`), and `convex-auth-marker` and `convex-validators` are notes for them. ESLint has the same rules and more about how queries are written, so its own list of what was there (`eslint-suppressions.json`) holds the old findings; `inspect` refuses a rule about the layers in it (`adopt/suppressed`).
  - **The backend is asked, not the code.** After the push, functions with their validators, HTTP routes, tables, indexes and jobs are read from the local backend and compared exactly in every later stage (`contract.ts`), so nothing in the schema is compared by text in `inspect`. Stage 1 compares the agent's lists with it. What a merge brings goes under `merged` in the state.
  - **HTTP API:** `POST /api/run/<file>/<function>`, nested files with slashes. A function that throws answers 200 with `"status": "error"`, so `backend.ts` gives the tests 560 instead, and one address for functions and HTTP routes. A test names its caller in `x-test-identity`; the backend takes that for a signed-in user, since no login provider can be reached.
  - **Convex 1.39 or later:** from then on a backend can declare its variables. Praxis's own variables are optional in an adopted project, and its example feature is left out (`foundation.ts`).
  - **Every statement is looked for.** A move takes the body of a function as it is, so `statements.ts` compares the old and the new code statement by statement and adds to the list what `logic.ts` cannot see, because it knows no Convex: another index, table, field or bound in a query, a value that is wrapped or comes from another object (`args.userId` for `ctx.userId`), a rule in a Zod validator, two statements in another order. `FunctionReader.also` is where a stack adds this.
  - **No command that works on a deployment is run** (`adopt/deployment-command`): a build that is `convex deploy --cmd "..."` could find a deployment in its arguments and the caller's sign-in. `detect` takes the inner command.
  - **New functions sign callers in another way than the old ones** (`requireUser` trusts the token alone). The decision record and the last steps say so (G).
  - The generated code is not written by the agent: `run` compares it with what Convex wrote on the local backend and says where the right one is (`adopt/generated-code`).

### Gin (`gin`)

- **Reading:** `readAlso(project, /\.go$/)`; `claims`: Gin in `go.mod`. `ServerDetected` and `serverState` fit as they are; `packageManager` is `go`. Routes with groups and handlers by import are its own reader. `manifest`: `go.mod`.
- **`run`:** `withServer(job, image, use, { query: "?sslmode=disable" })` for drivers that ask for TLS by default, then `runServer` with `go build`, `go test` and the project's migration tool as `ProjectStep`s. `formatter` is `null`: `gofmt` does not touch `.mjs`.
- **`compare`:** a reader for Go. `CodeUnit.imports` are resolved as relative paths, so turn `module/internal/users` into the path from the file.
- **Awkward:** the template's code imports `example.com/<name>/internal/…`; what `plan` and `reference.adjust` give must have the project's module path, and `doctor` then sees those files as edited. Praxis's migrator keeps its own `schema_versions` table and would apply the whole history again on a live database, so it is **decided** that the project keeps its own tool and table (golang-migrate and goose at least; others are refused by name), and Praxis's migration, and the ones `add` writes later, are in that tool's format.
- **Built** (2026-12-30, `stacks/gin/`), and what differs from the above or adds to it:
  - The record names the tool under `migrationTool` (`name`, `table`, `atStart`), and `cli/src/lifecycle/goProject.ts` puts the project's module path and that tool's format into everything Praxis writes or compares with.
  - In stage 3 the old history is applied with the old tool first, as on a live database, and then the new command or the application's own start.
  - The schema (tables, constraints, indexes, functions, triggers, policies, grants) is recorded in stage 1 with `pg_dump` and compared exactly in every later stage. Timeouts, Gin's settings, trusted proxies and the database pool are read from the code and compared.
  - The reference leaves out what the API did not have: Praxis's rate limits, security headers, CORS rules, body limit, `X-Request-ID` and Idempotency store. A check stops when one is turned on.
  - Atlas, tern, dbmate, sql-migrate, Flyway and others are refused by name, and so are GORM, `lib/pq`, pgx 4 and migrations written in Go.

### Django (`django`)

- **Reading:** `claims`: `manage.py`, or Django in a dependency file. `ServerDetected` and `serverState` fit; `packageManager` is `pdm`, `uv`, `poetry` or `pip`, from the lockfile, and `manifest` the file it reads. Routes come from `urls.py` and routers; write `<int:pk>` as `:pk`.
- **`run`:** `runServer` with the install, `manage.py check`, `manage.py migrate --noinput` and the tests as `ProjectStep`s. `withSandbox` sets `DATABASE_URL` and the separate `DB_*` and `POSTGRES_*` variables.
- **`frozen`:** `changedFiles(…, [":(glob)**/migrations/*.py"], true)`: an app may move, its migrations may not change. `inspect`: `makemigrations --check` in the copy finds nothing, so no table changes its name.
- **`compare`:** a reader for Python, with imports as relative paths, as for Go.
- **Awkward:** an app that moves keeps its `label` in its `AppConfig`, or its tables and the recorded migration names change. `verify` runs `pdm` (`cli/src/verify/commands.ts`), so support for the project's own tool comes with this stack: `uv` at least, others are refused by name. **Decided:** a project keeps its package tool. Settings modules and `DJANGO_SETTINGS_MODULE` are a start command: rule 6.
- **Built** (2026-12-30, `stacks/django/`), and what differs from the above or adds to it:
  - `makemigrations --check` does not notice a changed app label on a fresh database. So stage 1 records the catalog, the applied migrations, the URL patterns with their permission, authentication and throttle classes, and a hash of every setting, and every later stage compares them (`runtime.ts`).
  - uv and PDM are supported; Poetry, Pipenv, pip and Conda are refused by name. The record names uv under `pythonTool`, and `cli/src/foundation/pythonTool.ts` turns the text written for PDM into uv's.
  - Files that something outside the code names (an applied migration, a start command, `DJANGO_SETTINGS_MODULE`) stay under `legacyModules` and may only import from the new place (`legacy-module`).
  - `config/runtime.py` of the reference leaves out the check of the database at the start, so an API that starts without its database still does.
  - Django 6 is required, and an app with the label `core` that has migrations is refused, because Praxis's own app has that label.

## When the branches are merged

A stack's branch leaves these files alone and puts its text for them in the pull request; whoever merges adds it: `cli/CHANGELOG.md`, `docs/cli-commands.md` (the section on `adopt`), `docs/limits-and-disclaimers.md`, `docs/using-with-agents.md`, `docs/repository-map.md`, `README.md`, `cli/README.md` and `plugin/skills/praxiflow/SKILL.md`. After every merge: the two generated files above, `npm run docs:check`, all of `cli/tests/adopt`, and one end-to-end adoption of Express. The end-to-end tests use fixed container names, so only one of each may run at a time on a computer.
