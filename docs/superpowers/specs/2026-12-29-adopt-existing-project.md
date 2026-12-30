# Adopt an existing project

Status: Approved 2026-12-29. Written against `main` at `707255c5` (praxiflow 2.5.1). Paths are under `cli/` unless they start with `docs/`.

## Goal

A person has a working repository on a stack Praxis supports. Their agent restructures it in place to the Praxis architecture, and the Praxis commands and MCP tools then work on it as they do on a generated project.

Fixed by the owner: in place, not a new project beside the old one; supported stacks only. Section 14 of the 2.0 specification ("no in-place restructure") stays true for `upgrade` and for Praxis 1.x projects. `adopt` is a separate command.

**Stacks** (`src/config/v4.ts:39-63`): Express, Django and Gin, each with PostgreSQL; Convex and Supabase; with Next.js, Vite, Vue, Astro or Angular beside them. Everything else is refused by name: NestJS, Rails, MongoDB, and Express in JavaScript (decisions F1 and F2).

## What each command needs today

| Command | Needs | If the records are added to an existing repository by hand |
| --- | --- | --- |
| all of them | a valid `praxis.config.json` (`src/lifecycle/project.ts:57`, `src/verify/project.ts:154`) | refused without it |
| `status` | nothing more (`src/lifecycle/status.ts:96`) | shows doctor's errors |
| `explain`, `sync` | `praxis.architecture.json` (`src/lifecycle/sync.ts:111`) | `sync` leaves an existing `AGENTS.md` alone unless forced (`sync.ts:329`) |
| `doctor` | every file, anchor, dependency name, script and variable the configuration would generate (`src/lifecycle/doctor.ts:328-397`) | 77 errors on a small Express API |
| `verify` | `doctor` and the architecture rules without errors (`src/verify/steps/static.ts:308-367`), the scripts, and for the full run a Compose file with an `api` service and the three health paths (`src/verify/steps/runtime.ts:47-69`) | fails |
| `upgrade` | valid fingerprints (`src/lifecycle/upgrade.ts:167`) | changes nothing |
| `add resource` | the record; `@praxis:` anchors in the Prisma schema, OpenAPI file and router; two test helper files (`src/generators/resource.ts:51-133`) | refused |
| `add endpoint` | anchors inside the module's own files (`src/generators/endpoint.ts:112`) | refused |
| `add job` | a jobs capability and its worker file (`src/generators/job.ts:50-90`) | refused |
| `add migration` | the record and the migrations folder (`src/generators/migration.ts:22`) | works |

So the minimum is: both JSON records, valid fingerprints, the layer folders, the OpenAPI contract, the scripts and dependencies, the test helpers, and the anchors, including inside every module that existed before.

### Conflicts found

1. **`doctor` can say "ok" for a repository that was never adopted.** Tried on a small Express API with a `praxis.config.json` that has no `praxisVersion`: `doctor --fix` created 73 files, dated its own migration before the project's first one, left the old entry point in use, and reported no errors (`doctor.ts:884-905`). Only `--architecture` still failed. A green `doctor` is not proof of adoption.
2. **Fingerprints.** They mean "as Praxis wrote it". Adoption records what this version *would* write for the configuration, as `doctor --fix` already does when the version matches (`doctor.ts:1040-1046`). The project's own files then show as edited, `upgrade` never overwrites them, and missing files stay errors. Recording them as "unknown" would hide those errors in one warning.
3. **Files the project does not want** (it has its own CI or Dockerfile elsewhere). `--ignore` is not saved, and `verify` does not pass it (`static.ts:349`).
4. **Public URLs.** Generators and checks assume `/api/v1` (`resource.ts:106`, `src/lifecycle/architecture.ts:197`). Existing URLs must not change.
5. **Ports and service names.** `verify` reads `runtime` from the architecture record and tells people to set it (`runtime.ts:225`), but the record's schema rejects that key (`src/foundation/record.ts:258`), so `explain` and `sync` then fail. This is a bug today.
6. **Versions.** `doctor` compares dependency names, not versions (`doctor.ts:1195`), so exact pins do not block adoption. Major versions do: generated routes are plain `async` handlers (`src/generators/express/resourceFiles.ts:299`), which need Express 5, and the template uses Prisma 7.

## Who does what

**The CLI does what has one right answer:** detect or refuse, propose the configuration, list differences, write files that do not exist yet, run checks, record the result. It never moves or rewrites the project's code, and never commits.

**The agent does what needs judgement:** which code belongs to which feature, splitting routes, services and repositories, writing the behaviour tests, merging files both sides have, and asking the person when intent is unclear.

**Surface:** one command and one MCP tool, `adopt`, with the same inputs and `--json` output (`tests/mcp/parity.test.ts` requires this).

- `praxiflow adopt --check` reads only. It returns the detected stack, the proposed configuration, what blocks adoption and what would change.
- `praxiflow adopt` starts, using that configuration or one given with `--config`.
- `praxiflow adopt --next` runs the current stage's checks. If they pass it moves on and returns the next instructions; if not, it returns findings with file, line, rule and fix, like `verify`.

Progress is kept in `praxis.adoption.json`: configuration, start commit, stage, routes, hashes of the behaviour tests. `praxis.config.json` is written only in the last stage, so until then every other Praxis command refuses, and none can act on a half-moved repository.

## Before it starts

`adopt` refuses, writes nothing and says what to do when:

- the stack is not supported, or not released for adoption yet;
- the project already has `praxis.config.json` (use `upgrade`);
- the Git tree is not clean, or the current branch is the default branch;
- for Express: it is not TypeScript with ES modules, Express 5, Prisma 7 on PostgreSQL and a committed `prisma/migrations` history; or the repository holds several applications;
- a table named `idempotency_keys` already exists for something else.

**Undo:** the agent commits after each stage. Before merging, delete the branch. After merging, revert the pull request. Nothing is changed outside the repository.

## Stages

| Stage | Work | Check before the next stage |
| --- | --- | --- |
| 1. Record behaviour | The agent lists every route and writes HTTP tests against the *old* code: status, body, headers, sign-in, errors. The CLI adds routes it can find by reading the code. | The tests pass on the old code with a throwaway PostgreSQL. Every listed route has one. Their hashes are saved. |
| 2. Add what is missing | The CLI writes the foundation files that do not exist and adds missing dependencies by name. The agent merges files both sides have. | Install, build and all existing tests pass. Behaviour tests pass, unchanged. The app still starts from its old entry point. |
| 3. Move the code | One feature at a time, one commit each: modules, config, platform, then the composition root. | Behaviour tests pass, unchanged. No layer, environment or route error. Old migrations are byte-identical. The old entry point is gone; start command, port and variable names still work. |
| 4. Hand over | The CLI writes the records, fingerprints, agent files and a decision record, and removes `praxis.adoption.json`. | Full `verify` passes. In a temporary copy, `add resource` and `add endpoint` on an existing module succeed and `verify --fast` still passes. |

**Partly adopted repositories: not allowed.** There is no list of accepted violations. The rules are checked by separate tools with no shared way to excuse one, and an agent copies whatever pattern it sees, so excused code would spread. For a large repository the relief is different: every commit in stages 1 to 3 is ordinary working code and may be merged to `main` on its own, continuing on a new branch. The project becomes a Praxis project only at stage 4.

## Risks

- **No tests, so behaviour changes unseen.** Stage 1 is required, not advice. The tests cannot change later without the stage failing. Routes built at run time are invisible to the CLI, so the agent must list them and the person confirms the list. Background work and external calls that tests cannot reach are named in the pull request.
- **The production baseline changes behaviour.** Praxis's app factory brings rate limits, a body limit, CORS rules, security headers and its own error format. During adoption the project keeps its current values and error format. Each difference is listed in the decision record for a later change.
- **Live database.** `adopt` connects only to a PostgreSQL container it starts itself and sets `DATABASE_URL` for every process it runs. It never edits, renames, reorders or squashes an existing migration, and never runs `prisma migrate dev`, `reset`, `resolve` or `db push`. It adds one migration, for the idempotency table, dated after the project's last one; it reaches a live database only through the project's own deployment. `verify` has a gap to close first: when Compose has no PostgreSQL service it recognises, it runs the migrate command with the project's own `DATABASE_URL` (`runtime.ts:189-192`).
- **Secrets.** `.env` files are never read or printed; only variable names from code and `.env.example` are used. The generated CI scans the whole Git history with Gitleaks, so an old leaked secret may fail it. That is reported, not hidden.
- **CI and deployment.** Existing workflows and hosting files are never overwritten or deleted. A project that has CI keeps it: Praxis's workflow goes on the `exclude` list (step 2 below) and the agent adds `verify` to the existing one. The agent lists every file that names an old path. Nothing is deployed.

## First release and order

**Express first: backend only, one application, TypeScript, Prisma, PostgreSQL.** Express is the reference for the layout. It has the strongest static checks (imports, routes against OpenAPI) and an end-to-end generator test to build on. Supabase would need less restructuring, but its rules reach into database access policies, where a mistake exposes data.

Each numbered step is one pull request that can be merged alone.

1. **Safety fixes.** `doctor --fix` does not add a whole foundation to a project that has none of it. `verify` migrates and seeds only a database it started or one given to it on purpose. *Accept:* both cases above become failing-then-passing tests; the 1.4.4 fixture still repairs.
2. **Let the records describe an existing API.** A saved `exclude` list that `doctor`, `verify`, `diff` and `upgrade` honour; an API prefix and `runtime` in the architecture record, used by generators and checks. *Accept:* generated projects are byte-identical (`determinism.mjs`); a project on `/api` and port 3000 passes `verify` and `add resource`.
3. **`adopt --check`**, CLI and MCP. *Accept:* every fixture is accepted or refused with the right reason and exit code; nothing is written.
4. **Stages 1 and 2.** *Accept:* no existing file is overwritten; changing a behaviour test fails the stage; an interrupted run leaves the tree as it was.
5. **Stages 3 and 4, plugin skill, docs.** *Accept:* the end-to-end fixture passes and the later commands work on the result. This is the first release.
6. Then one pull request each, with its own fixtures and refusal rules: **Express full-stack**, **Supabase**, **Convex**, **Gin**, **Django**. Gin's template keeps its own migration table (`schema_versions`), so an existing history needs a bridge. Django is last: moving a model to another app changes its default table name and its migration history.

**Fixtures** (written by us, small):

- An Express API with flat routes, `/api` URLs, three migrations, Jest tests, its own CI and Dockerfile, no layers; and the same API adopted by hand, so every stage is tested without a model.
- Refusals: NestJS, JavaScript, MongoDB, Express 4, several applications, no migration history, dirty tree, default branch, already Praxis.
- A `.env` whose `DATABASE_URL` points at a listener that fails the test if anything connects.
- End to end, opt-in like `PRAXIS_GENERATORS_E2E`: a real agent adopts the first fixture, graded by behaviour tests it never saw.

Before the release is announced, the owner tries it on one real repository.

## Settled while building

- **Stage 2 adds less than planned.** Only code nothing runs yet: the config, platform and http layers, the OpenAPI file, one migration, and the packages those files import. Praxis's tests, its lint, format and build settings, `Dockerfile`, `docker-compose.yml` and `.npmrc` move to stage 3, its CI and agent files to stage 4. Its Vitest tests would break a project that uses Jest, and a `Dockerfile` that appears on `main` makes some hosts build the project differently.
- **A file waits when it imports one the project has under the same name**, because it would not compile before the two are merged.
- **Behaviour tests are HTTP only** and run on Node's own runner, in `test/behaviour`. They import nothing from the project, so they need no change when its files move. `adopt` watches the requests to know which routes are covered, and runs each test file once against wrong answers, which it must notice.
- **The project's code runs in a copy** without `.env` files and with a small environment, not in the repository. Setting `DATABASE_URL` alone is not enough: an application may read `.env` over it, or use another variable.
- **Prisma 8 exists now.** The templates use Prisma 7, so a project on 8 is refused as too new.
- A migration name with capital letters is common (`20250402140210_AddOrders`), and `praxiflow add migration` did not count it when it dated the next one. Now it does.
- **Stage 3 has a reference folder.** The agent needs the template's composition root, tests and settings to merge with. `adopt` writes them to a temporary folder, with one generated module as the example.
- **Stages 3 and 4 are judged by the real commands.** The records are written to the copy first, and `verify`, `doctor` and the generators run there. Every finding counts, notes included. The records reach the project when stage 3 passes, so stage 4 is the first in which the project is a Praxis project.
- **`.npmrc` is on the exclude list from the start**: its `engine-strict` would fail an install on a host with another npm.
- **An address built from `DB_HOST` and the like is refused**, because Praxis's configuration and `verify` read one address.
- **Moving code is the work; changing business logic is not.** The owner's rule: files may move and split, but no condition, calculation, query, message or order of effects changes, and what looks like a bug is told, not corrected. Tests show only what they ask about, so when stage 3 passes `adopt` also compares every function with the start commit and lists what is gone, changed or new. The list is for the person to read and stops nothing, because splitting a handler changes code by necessity. It is kept in the decision record. The package has no parser at run time, and none was added: the reader works on tokens and brackets.
- The behaviour tests must be left out of the formatter, or the project's own format script changes them.

## Out of scope

Later work: a backend that is one folder of its repository, in [its own plan](2026-12-29-adopt-backend-in-a-folder.md).

Changing framework, language, ORM or database; major version upgrades; repositories with several applications; frontend-only projects (they have no architecture record, so there is little to adopt, `sync.ts:102`); redesigning screens; Praxis 1.x projects; adding capabilities during adoption; touching live databases, hosting or secrets.

## Decisions

Settled by the owner on 2026-12-29.

1. **No partly adopted repositories.** Each stage may be merged to `main` as ordinary code instead.
2. **The first release takes Express 5 with Prisma 7, backend only.** Older projects upgrade first, as a separate change. This excludes many repositories at first but keeps two risky changes apart.
3. **Adoption stops when the behaviour tests cannot be written or run.** There is no option to skip them.
4. **The project keeps its current limits, CORS and error format during adoption.** The differences are listed for later.
