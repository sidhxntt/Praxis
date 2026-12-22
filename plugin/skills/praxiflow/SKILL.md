---
name: praxiflow
description: Creates a new project with Praxis (praxiflow) - a Next.js, Vite, Vue, Astro or Angular frontend, an Express API, or a production Django or Go backend - from a plain description, and adds modules to, checks and diffs a project Praxis generated. Use when the user wants to start, scaffold or generate a new app, site, API or backend, including when they describe what they want without naming technologies, or wants to add a cache, auth, database, deployment target or Pro capability to a project that has a praxis.config.json.
---

# Create a project with Praxis

Praxis writes a new project from a validated configuration. You do not
choose files or write boilerplate; you choose a configuration, confirm it
with the user, and let Praxis generate it. The same configuration always
produces the same project.

## Tools

The plugin's MCP server (`praxiflow`) gives you seventeen tools:

| Tool | Use it to |
| --- | --- |
| `propose_config` | Turn the user's own words into a configuration with a one-line reason for every choice |
| `list_options` | See every question, its values and what each means, the defaults and the rules |
| `validate_config` | Check a configuration; an invalid one comes back with the valid values |
| `dry_run` | See the destination, modules and every file that would be written; writes nothing |
| `create_project` | Write the project. Never writes into an existing folder |
| `add_module` | Add a module to a project Praxis generated (`project` is its folder); `dryRun: true` lists every change first |
| `doctor` | Check a generated project against its praxis.config.json: module files, `@praxis:` anchors, wiring, dependencies; tells the project's edits from template changes; lists the fixes `doctor_fix` would make |
| `doctor_fix` | Apply the known fixes `doctor` lists to files still as Praxis wrote them, and record fingerprints for an older project; `force: true` also changes edited files |
| `diff` | Show what changed in a generated project since generation, with template-only differences listed apart as `upgrades` |
| `verify` | Check a generated project the way its CI does: lint, type check, architecture, the OpenAPI contract, `doctor`, unit and integration tests and, unless `fast`, the running stack. Every finding has `file`, `line`, `rule`, `message` and `fix` |
| `add_resource` | On Express, Django or Gin: write a feature module (routes, service, repository, schemas, errors, tests), its model and migration, OpenAPI paths and router registration. On Convex: the table and indexes in `schema.ts`, `<name>/{queries,mutations,internal,handler}.ts` and `handler.test.ts`. On Supabase: a table migration with row level security, a pgTAP suite and the regenerated types. `fields` such as `title:string,price:int,ownerId:ref(users)` |
| `add_endpoint` | Express, Django and Gin: add one route (handler, service function, schemas, OpenAPI operation, test) to a module `add_resource` wrote |
| `add_function` | Convex: add a function to a feature with `auth` user (a query, mutation or action calling `requireUser` first), webhook, public or operator (an HTTP route that verifies its caller first), its handler function and a test. Supabase (no `feature`): write an Edge Function (index, handler, test, deno.json), its config.toml block with the matching `verify_jwt`, and its env names; `auth` is `user`, `webhook`, `hook`, `public` or `operator` |
| `add_internal` | Convex: add an internal mutation (the privileged surface for actions, crons and `npx convex run`) and a test that no client can call it |
| `add_job` | Add a background job to a module; needs the background-jobs capability (scheduled-jobs with `schedule`; on Convex a `crons.ts` entry; on Supabase a `pg_cron` schedule, no module) |
| `add_migration` | An empty migration with a header for SQL the user writes (Prisma on Express, supabase/migrations on Supabase). Convex: a `convex/CHANGES.md` entry and a dry-run-by-default migration function |
| `add_rpc` | On a Supabase project: write a security definer function with a fixed search_path, the revoke/grant pair for `role` (`authenticated` or `service_role`) and its pgTAP privilege test |
| `status` | The project at a glance: architecture, drift, stale agent files, what can be added, an available upgrade, and `next`, the command to run next |
| `explain` | Ask what a path is before adding or moving code there: its layer, rules, `mayImport`, `importedBy`, the generator to use and the docs to read (projects with `praxis.architecture.json`) |
| `sync` | Regenerate AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config from `praxis.architecture.json` after adding or removing a feature folder; files the user edited are left alone unless `force: true` |

Every tool that takes a configuration accepts `config` (the
praxis.config.json shape), `answers` (one value per builder question, such
as `{"type": "frontend", "framework": "vue"}`), or both; answers win. Any
question left out takes its default. Pass `name` for the project name and
`directory` for the folder it is created in (defaults to the current
working directory).

If the MCP server is not available, run the CLI with the same options and
read its JSON output instead:

```bash
npx praxiflow propose "a booking site for my yoga studio" --json
npx praxiflow options --json
npx praxiflow yoga-studio --type fullstack --auth self-hosted --dry-run --json
npx praxiflow yoga-studio --type fullstack --auth self-hosted --no-install --json
```

Never start the interactive builder (`npx praxiflow` with no flags): it
needs a person at a terminal.

## Steps

1. **Ask what they are building, in their words.** Who uses it, whether
   people sign in, whether it stores data, where it should run. Do not ask
   them to pick technologies unless they want to.
2. **Propose.** Call `propose_config` with their description. Show the
   `summary`, then each explanation in plain language, and any `notes`
   (things Praxis does not generate, such as payments). Ask whether to go
   ahead or change something. The project type follows the words: a
   frontend, a static site or a framework on Vercel or Netlify is a
   frontend; an API, backend or server is a backend; both, or screens that
   keep data, sign in or cache, are full-stack. If the reason says nothing
   narrowed it down, ask. The name is `my-app` unless the description gives
   one ("called X", "named X", a quoted name, "X app", "for my X"); ask for
   a name and pass it as `name`.
3. **Adjust.** Turn each requested change into an answer (call
   `list_options` if you need the exact value) and call `validate_config`
   with the proposed `config` plus your `answers`. If it is invalid, the
   result names the field and lists the valid values; fix it and retry
   rather than guessing.
4. **Preview.** Call `dry_run` and tell the user where the project will be
   written and what it contains (modules and a short description of the
   files, not the whole list unless asked).
5. **Create.** Call `create_project` with the same arguments. Installing
   dependencies is off by default because it can take minutes; pass
   `install: true` only if the user wants it now.
6. **Hand over.** Show the returned `nextSteps` and explain each in one
   sentence (for example, "copy .env.example to .env, then set
   JWT_SECRET"). Point to the generated README.md.

## Changing a project Praxis generated

A project with a `praxis.config.json` was generated by Praxis. Its
AGENTS.md has a "Changing the foundation" section listing the modules that
project accepts and the `npx praxiflow@<version>` commands to use.

1. Call `add_module` with `project`, `module` and `dryRun: true`. Show the
   user the files it would create or update and any `notes`.
2. Call it again without `dryRun`. Installing is off by default; show the
   returned `nextSteps` (the install command, new environment keys).
3. Call `doctor` to confirm the project is consistent. `ok: false` with
   findings is an answer, not a failure: explain each finding and its `fix`.
4. After any change to the code, call `verify` (`fast: true` while you
   work, the full run before you finish) and fix each finding at its
   `file` and `line` as its `fix` says, until `ok` is true. A missing tool
   such as Docker comes back as the error code `missing_tools`.

When `doctor` reports a `known-defect` (projects from Praxis 1.4.4 and
earlier) or `fingerprints: "missing"`, show the user its `fixes`, then call
`doctor_fix`. It changes only files still as Praxis wrote them, applies
each fix whole or not at all, and records fingerprints so later checks are
exact. Pass `force: true` only after the user agrees that edited files may
change.

In a project with `praxis.architecture.json`, call `explain` with the path
before you add or move code, and `sync` after you add or remove a folder
under `src/modules/`: `doctor` fails while an agent file is stale. `sync`
returns each file with `action` `skip` when the user edited it; pass
`force: true` only after the user agrees.

`add_module` only adds. Replacing a module (one cache with another) or
changing the project type means generating a new project. Use `diff` when
the user asks what changed since generation. Errors from these tools use
the codes `project_not_found`, `usage`, `add_conflict` (with `problems`;
nothing was written) and `install_failed`. A module that implies Terraform
in a project with no cloud yet needs `cloud` (`aws`, `azure` or `gcp`).

For feature code on an Express project, use the generators instead of
writing the structure by hand: `add_resource` (create the referenced
resource first), then `add_endpoint`, `add_job` and `add_migration`, each
with `dryRun: true` first. They never overwrite a file: a second run is an
error with code `conflict` and nothing written. `add_job` answers
`capability_missing` when the project lacks the capability. On a
Supabase project the same tools write migrations with row level security
and pgTAP suites (`add_resource`), and `add_function` and `add_rpc` write
Edge Functions and security definer functions; `add_endpoint` points to
`add_function`. After
`add_resource`, show the user `nextSteps` (apply the migration).

A Praxis Express backend and a Praxis Pro API (Django or Go) commit
`openapi/openapi.yaml`. To call one from a TypeScript frontend, run `npx
praxiflow client <api>/openapi/openapi.yaml --out frontend/src/api` (in a
full-stack workspace, `backend/openapi/openapi.yaml`; there is no MCP tool
for this); the README and `AGENTS.md` give the exact command.

## Rules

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
  `invalid_config`, `usage`, `destination_exists`, `missing_tools`,
  `setup_failed` or `error`. Read `error.validValues` when present.
