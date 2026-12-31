---
name: praxiflow
description: Builds with Praxis, the architecture foundation for agentic development - proposes and creates a production-ready project (a server backend in TypeScript + Express, Python + Django or Go + Gin with PostgreSQL, a serverless Convex or Supabase backend, a Next.js, Vite, Vue, Astro or Angular frontend, or a full-stack pair) from a plain description, then adds every feature through its generators and checks the work with verify. Use when the user wants to start an app, site, API or backend, even without naming technologies, and whenever you add features to, change, check or upgrade a project that has a praxis.config.json.
---

# Build with Praxis

Praxis gives a project one deliberate, documented, production-ready
architecture and keeps it enforced. You do not invent a structure: you
choose a configuration with the user, let Praxis write the project, add each
feature through a generator, edit the code it writes, and let `verify` tell
you whether the result still holds. The same configuration always gives the
same project, and the project depends on nothing from Praxis at run time.

The flow is always the same:

1. **propose** a configuration from the user's own words, and confirm it;
2. **create** the project;
3. for each feature, run the **generators** (never hand-roll the structure they cover);
4. **edit** the generated code to do what the user asked;
5. **verify**, and fix every finding until `ok` is true.

## Tools

The plugin's MCP server (`praxiflow`) gives you twenty-seven tools. Each one
takes the same inputs and returns the same JSON document as the CLI command
it names, with `--json` (`praxiflow schema --output <command>` prints the
JSON Schema of each).

| Tool | CLI | Use it to |
| --- | --- | --- |
| `propose_config` | `praxiflow propose` | Turn the user's words into a schema version 4 configuration with a one-line reason for every choice: server or serverless, the stack or platform, auth, capabilities, the frontend |
| `list_options` | `praxiflow options` | See every question, its values and what each means, the defaults, the rules and which capabilities each serverless platform refuses, with the reason |
| `validate_config` | | Check a configuration; an invalid one comes back with the valid values |
| `dry_run` | `praxiflow --dry-run` | See the destination, modules and every file that would be written; writes nothing |
| `create_project` | `praxiflow create` | Write the project. Never writes into an existing folder |
| `choose_template` | `praxiflow templates` | Open the local template gallery in the person's browser; returns its `url` and an `id` at once |
| `template_choice` | `praxiflow templates` | For that `id`: `waiting`, or the picked template (or `starter`); with `out`, also write a frontend-only project with it into an empty folder and list the files to copy |
| `feature` | `praxiflow feature` | In a project Praxis did **not** generate: add the SEO and AI-search files (`seo`) or the design skills (`design`) and get the steps left to do, or write a backend feature as reference code to a separate folder (`stack` and `out`) |
| `adopt` | `praxiflow adopt` | For an existing backend Praxis did **not** generate (Express, alone or with its frontend; Django; Gin; Supabase; Convex): bring it onto the Praxis architecture in place, stage by stage. `check` first: whether it can be, every blocker with its fix, and what would change. Then without it to start, and `next` after each stage's steps are done and committed. See "Adopt an existing backend" |
| `add_resource` | `praxiflow add resource` | Write a feature: on Express, Django or Gin the module folder (routes, service, repository, schemas, errors, tests), its model and migration, the OpenAPI paths and the router registration; on Convex the table and indexes in `schema.ts`, `<name>/{queries,mutations,internal,handler}.ts` and `handler.test.ts`; on Supabase a table migration with row level security, a pgTAP suite and the regenerated types. `fields` such as `title:string,price:int,ownerId:ref(users)` |
| `add_endpoint` | `praxiflow add endpoint` | Express, Django and Gin: add one route (handler, service function, schemas, OpenAPI operation, test) to a module `add_resource` wrote |
| `add_job` | `praxiflow add job` | Add a background job to a module; needs the background-jobs capability (scheduled-jobs with `schedule`; on Convex a `crons.ts` entry; on Supabase a `pg_cron` schedule, no module) |
| `add_migration` | `praxiflow add migration` | An empty migration for SQL the user writes (Prisma, Django or Gin migrations; supabase/migrations). Convex: a `convex/CHANGES.md` entry and a dry-run-by-default migration function |
| `add_function` | `praxiflow add function` | Convex: a query, mutation or action with `auth` user (calls `requireUser` first), or an HTTP route for webhook, public or operator that verifies its caller first. Supabase (no `feature`): an Edge Function with the verifier for `auth` user, webhook, hook, public or operator |
| `add_internal` | `praxiflow add internal` | Convex: an internal mutation (the privileged surface for actions, crons and `npx convex run`) and a test that no client can call it |
| `add_rpc` | `praxiflow add rpc` | Supabase: a security definer function with a fixed search_path, the revoke and grant for `role` and its pgTAP privilege test |
| `client` | `praxiflow client` | Write a typed TypeScript client (`<out>/index.ts`) from an OpenAPI file; give `openapi` and `out` |
| `view` | `praxiflow view` | Start the project's read-only dashboard and get its URL for the user to open; one per project, served while the MCP server runs |
| `explain` | `praxiflow explain` | Before you add or move code: what a path is, its layer, rules, `mayImport`, `importedBy`, the generator to use and the docs to read |
| `verify` | `praxiflow verify` | Check the project the way its CI does: format, lint, type check, the architecture check, the OpenAPI contract, `doctor`, unit and integration tests, the frontend's own lint, type check and tests and, unless `fast`, the running stack and its capability probes. Every finding has `file`, `line`, `rule`, `message` and `fix` |
| `status` | `praxiflow status` | The project at a glance: architecture, drift, stale agent files, what can be added, an available upgrade, and `next`, the command to run next |
| `sync` | `praxiflow sync` | Regenerate AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config from `praxis.architecture.json` after adding or removing a feature folder |
| `add_module` | `praxiflow add <module>` | Add a capability, an auth option, infrastructure or a deploy target the project did not choose at creation (`dryRun: true` first). `status: "incomplete"`: do every item of `steps` in its file, then run `doctor`; the module does not work before that |
| `doctor` | `praxiflow doctor` | Check the project against its praxis.config.json; `architecture: true` also checks the layer and contract rules |
| `doctor_fix` | `praxiflow doctor --fix` | Apply the known fixes `doctor` lists to files still as Praxis wrote them, and record fingerprints for an older project |
| `diff` | `praxiflow diff` | What changed in the project since generation, with template-only differences listed apart as `upgrades` |
| `upgrade` | `praxiflow upgrade` | Move the project onto this Praxis version's foundation: applies only fingerprint-exact changes, lists the rest under `manual`, appends a decision record; on a 1.x layout it lists what to move and, with `out`, generates a 2.0 project next to it |

Every tool that takes a configuration accepts `config` (the
praxis.config.json shape, schema version 4), `answers` (one value per
builder question, such as `{"architecture": "serverless", "platform":
"supabase"}`), or both; answers win. Any question left out takes its
default. Pass `name` for the project name and `directory` for the folder it
is created in (defaults to the current working directory). Project tools
take `project`, the project's folder.

If the MCP server is not available, run the CLI with the same inputs and
read its JSON output instead. Every command runs without a terminal:

```bash
npx praxiflow propose "a booking site for my yoga studio where clients log in" --json
npx praxiflow yoga-studio --type fullstack --stack express --auth jwt --dry-run --json
npx praxiflow yoga-studio --type fullstack --stack express --auth jwt --json
cd yoga-studio && npx praxiflow add resource bookings --fields "startsAt:datetime,clientId:ref(users)" --json
npx praxiflow verify --fast --json
```

Never start the interactive builder (`npx praxiflow` with no flags outside a
project): it needs a person at a terminal.

## 1. Propose

Ask what they are building, in their words: who uses it, whether people
sign in, what it stores, what runs in the background, where it should run.
Do not ask them to pick technologies unless they want to.

Call `propose_config` with the description. Show the `summary`, then each
explanation in plain language, and every `notes` entry (things Praxis does
not generate, such as payments, or assumptions to confirm). The proposal
follows the words: "Supabase", "Convex", "serverless", "realtime database"
or "no servers to run" give a serverless backend; "Django", "Python", "Go"
or "Gin" give that server stack; anything else that needs an API gets
TypeScript + Express with PostgreSQL. Capabilities follow what the
description needs (sign-in, background jobs, email, uploads, search,
metrics, Kubernetes, Terraform), and on a serverless platform only the ones
that apply there are proposed. The name is `my-app` unless the description
gives one; ask for a name and pass it as `name`.

To change a choice, turn it into an answer (call `list_options` for the
exact value) and call `validate_config` with the proposed `config` plus your
`answers`. An invalid configuration names the field and lists the valid
values; fix it rather than guessing. A capability a platform manages itself
is refused with the reason: say so to the user.

## A project Praxis did not generate

The other tools need a project Praxis generated. For one feature in somebody else's project call `feature`:

- `seo` (give the frontend's folder as `project`) and `design` add files and change none. Then do every returned step yourself, tell the user what is under `skipped`, and build the project.
- A backend feature such as `jwt-auth`, `background-jobs`, `email-tasks` or `object-storage` is reference code, not a drop-in. Give the closest `stack` and a new temporary folder as `out`, read its `README.md`, write the feature in the project's own structure with its tests, and delete the folder.

### Adopt an existing backend

When the user wants their existing backend on the Praxis architecture, call `adopt` and do what it returns:

1. `check: true`, with `project` set to the backend's folder when it is not the repository's root (`project: "server"`; keep passing it to every later tool). Show the user the blockers, what would change and the routes it found. Upgrading a framework, or moving to TypeScript, is a change of its own that comes first: never fold it into the adoption.
2. Work on a branch of its own. Call `adopt` without `check`; it returns the `steps` of stage 1.
3. Do the steps, commit, then call it with `next: true`. `ok: false` lists `findings` to fix; `ok: true` returns the steps of the next stage. A call takes minutes and needs Docker (on Convex it does not).
4. Go on until `stage` is null. Then the other tools work on the project.

Rules for it:

- The user must see the whole list of routes in stage 1 and say what is missing. A route that is not listed is not checked.
- Move files, split them, and correct imports and wiring as much as the layers need. Do not change business logic: no condition, calculation, query or message, and not the order in which things happen. When something looks like a bug or unsafe, leave it as it is and tell the user.
- When stage 3 passes, `logic` compares every function with the old code. Show the user the whole list: for each entry, what differs and why. Put back what the move did not need, and write the reason beside the rest in the decision record. It is a list to read, not a check that fails: do not leave an entry out because the tests pass.
- An Express backend and a frontend in one repository: run `check` at the root. If it refuses because other projects are there, show the user the note: adopting the two together is their decision. Do not change the frontend apart from import paths.
- Supabase: never edit an old migration, a policy, a grant, a database function or `verify_jwt`, and keep every function's folder name. Convex: keep every file with functions where it is and move only their code, word for word; never run `npx convex dev` against a deployment. Django: an app keeps its label and its migration names. Gin: the module path and the migration tool stay.
- Routes and functions added with the generators have no sign-in of the project's own: put it in front of them, and say so to the user.
- Record what the API does, not what it should do. If you find a bug or a security hole, tell the user and leave it: fixing it is a later change.
- After stage 1 never edit `test/behaviour`. A failing test means the code changed behaviour.
- `adopt/answer-changed` and `adopt/path-matching` mean an answer is not what the old code gave. Correct the code. Only when the user wants the change, add it to `accepted` in `praxis.adoption.json` with their reason.
- Never add an entry to `exclude`, a `note` to a route, or a change to a copied test only to make a finding go away. Tell the user about each one.
- Put no real secret in `praxis.adoption.json`, and no value that can send mail, charge a card or reach a real service: the application is started for real.
- For a backend in a folder, commit only that folder. Outside it, change only the files the steps name, and tell the user.
- Never run a migration yourself. The new one runs with the project's own deployment.

## The landing page

For a project with a frontend, let the person pick. You have a terminal, so
use the local gallery: `choose_template`, give them the `url`, then
`template_choice` once they have picked (`npx praxiflow templates` does the
same). A chat without a terminal, such as Claude Desktop, shows the website's
preview links instead: <https://praxissflow.netlify.app/preview>.

To change the template of an existing project, do it yourself; Praxis does
not. Call `choose_template` with the project's framework (and language), then
`template_choice` with `out` set to a new temporary folder. Copy the files it
lists (home page, components, public pictures and fonts, the media lock and
fetch script, `theme.css`, `DESIGN.md`, `NOTICE`) into the frontend, add the
`package.json` scripts the page needs, and add its new `.gitignore` lines
while keeping every line already there. Never overwrite a file the person
edited without showing them and asking. Copy the project's own "Design
decisions" section into the new `DESIGN.md`, and keep `site.json`, the SEO
files and the earlier template's files (`doctor` reports them if they are
gone). Run the frontend's `media` script for a template, call `verify`, and
delete the folder.

## 2. Create

Call `dry_run` and tell the user where the project goes and what it
contains (the modules and a short description, not the whole file list
unless asked). Then call `create_project` with the same arguments.
Installing dependencies is off by default because it can take minutes, but the
generators and `verify` need them (on Express, `add_resource` answers
`missing_tools` without the project's Prisma CLI). If you will add features
next, tell the user and pass `install: true`, or install before step 3. Show the returned
`nextSteps` and explain each in one sentence.

Read the new project's `AGENTS.md` and `praxis.architecture.json` before
writing code: they name the layers, what each may import, the commands and
the generators.

## 3. Generators for every feature

For each feature the user asks for, use the generators instead of writing
the structure by hand, each with `dryRun: true` first:

- a new kind of thing the app stores: `add_resource` (create a resource
  another one refers to first);
- one more route on an existing feature: `add_endpoint` (Express, Django,
  Gin) or `add_function` (Convex, Supabase);
- work in the background or on a schedule: `add_job`;
- a schema change the resource generator does not cover: `add_migration`;
- privileged server-side work: `add_internal` (Convex) or `add_rpc` (Supabase).

They never overwrite a file: a second run is an error with code `conflict`
and nothing written. `add_job` answers `capability_missing` when the
project lacks the capability; add it with `add_module` (after asking the
user) and run the generator again. After `add_resource`, show the user its
`nextSteps` (applying the migration).

Before you put code anywhere a generator does not, call `explain` with the
path. If it is outside every layer, choose a path that is in one.

## 4. Edit

Edit the generated code to do what the user asked: the service functions,
the schemas, the queries, the tests. Keep to the layer rules `explain` and
`AGENTS.md` give; read the environment only in the config layer. Keep
`openapi/openapi.yaml` in step with every route you add or change. After you
add or remove a feature folder by hand, call `sync`.

## 5. Verify

After every change call `verify` (`fast: true` while you work, the full run
before you finish). Fix each finding at its `file` and `line` as its `fix`
says, and call `verify` again until `ok` is true. A missing tool such as
Docker comes back as the error code `missing_tools`: tell the user what to
install rather than skipping the check.

## Later: keeping the foundation current

- `status` says what to do next in a project; start there when you are
  dropped into one.
- `add_module` adds a capability, auth option, infrastructure or deploy
  target, `dryRun: true` first. It only adds; replacing a choice means a
  new project. It appends a decision record under `docs/decisions/` when it
  changes the architecture: write the reasons in it with the user.
- `doctor` checks the project against its record. `ok: false` with
  findings is an answer, not a failure. When it reports a `known-defect` or
  `fingerprints: "missing"`, show the user its `fixes`, then call
  `doctor_fix`. Pass `force: true` only after the user agrees.
- `upgrade` moves the project to the running Praxis version. Call it with
  `dryRun: true`, show the user `applied` and `manual`, then call it again.
  It never changes a file the project edited; explain each `manual` item
  (`diff` shows the template's version). On a project with the 1.x layout
  (`layout: "1.x"`) it changes nothing in place: show the user
  `layoutChange.message` and `moves`, and, if they agree, call it with
  `out` set to a new folder, then move each listed file there and run
  `verify` in the new project.
- `diff` answers "what changed since generation".
- For the user (not for you): `npx praxiflow view` opens a read-only
  dashboard of the features, architecture, API, health, verify runs and trends
  in their browser. The `view` tool
  starts it; suggest it when they want to see the project rather than read it.
- A project with a frontend carries a design and agent kit: skills in
  `.claude/skills/` (`web-design` for any UI work, `brand`, `threejs`,
  `web-motion`), guides in `docs/agents/` and a design decisions section
  in the frontend's `DESIGN.md`. For UI work, read
  `DESIGN.md` and follow `.claude/skills/web-design/SKILL.md`; if the
  project uses a `ui.<style>` landing page, that design is the starting point.
- A Praxis server backend commits `openapi/openapi.yaml`. To call it from a
  TypeScript frontend, run `npx praxiflow client <api>/openapi/openapi.yaml
  --out frontend/src/api` (no MCP tool reads an OpenAPI file); `AGENTS.md`
  gives the exact command.

## Rules

- Never hand-roll structure a generator covers: modules, routes, models,
  migrations, jobs, functions.
- Never write or edit praxis.config.json by hand to create a project; build
  the configuration through `propose_config`, `answers` and
  `validate_config`.
- Never pass `outDir` or a `directory` that already contains the project
  name; Praxis refuses to overwrite, and the error says so.
- Use lowercase letters, digits and hyphens for names. If a name is
  rejected, use the suggested slug in the error.
- Terraform needs a cloud (`aws`, `azure` or `gcp`). Ask the user rather
  than assuming when it matters to them.
- For a team: put the shared stack in a preset file and give each service a
  config with `"extends": "<path to preset>"` and its own `"name"`. Pass it
  as `config` (relative paths resolve against `directory`).
- Errors from every tool have a stable `error.code`: `invalid_value`,
  `invalid_config`, `not_available`, `usage`, `project_not_found`,
  `project_newer`, `destination_exists`, `add_conflict`, `conflict`,
  `capability_missing`, `missing_tools`, `install_failed`, `setup_failed`
  or `error`. Read `error.validValues` when present.
