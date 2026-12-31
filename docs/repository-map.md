# Repository map

## Top-level ownership

| Path | Owner and purpose | Published? |
| --- | --- | --- |
| `cli/` | The Praxis CLI (`praxiflow`): generator, manifests, foundation library, generators, verify, MCP server, UI artifacts, and tests | Public npm package `praxiflow` |
| `web/` | Public Next.js product website; its questionnaire reads `web/lib/cli-options.json` (`praxiflow options --json`) | Deployed separately, at praxissflow.netlify.app |
| `docs/` | Human/agent documentation source and design records | Rendered to GitHub Wiki |
| `eval/` | The agent evaluation: tasks, arms, runner, grader (no Praxis code) and report | Repository only |
| `scripts/` | Documentation tooling, the website options export (`export-cli-options.mjs`) and the owner-run `register-lookalike-names.sh` | Repository only |
| `.github/workflows/` | CI, UI matrix, landing-page templates in a browser, frontend and Express output audit (`flow-output.yml`), the agent evaluation (`eval.yml`, manual only), generated-project runtime and infrastructure, secret scan, npm publish (`publish-cli.yml`), releases, Wiki publication | GitHub Actions |
| `package.json` | Private npm workspace and shared commands | Not published |
| `LICENSE.txt`, `NOTICE` | The [licence](licence.md) and the notices for artwork, fonts and third-party skills | — |

## CLI source map

| Path | Responsibility |
| --- | --- |
| `cli/src/index.ts` | Executable entry point and top-level error boundary |
| `cli/src/cli/command.ts` | Argument grammar and `ParsedCommand` |
| `cli/src/cli/run.ts` | Command routing, `--json` error documents |
| `cli/src/cli/catalog.ts` | Every builder question as data: flag, values, defaults, rules |
| `cli/src/cli/answers.ts` | Answer flags laid over defaults, a preset or a file |
| `cli/src/cli/project.ts` | Prepare, dry-run and create with a machine-readable report |
| `cli/src/cli/jsonSchema.ts` | JSON Schema of `praxis.config.json` (committed at `cli/schema/`) |
| `cli/src/cli/propose.ts` | Configuration proposed from a plain description, with reasons |
| `cli/src/mcp/server.ts` | `praxiflow mcp`: MCP server on stdio |
| `cli/src/config/preset.ts` | Team presets: `extends` resolution and merging |
| `plugin/` | Claude Code plugin: skill and MCP wiring |
| `cli/src/workflow/runCreate.ts` | Interactive questionnaire and create orchestration |
| `cli/src/workflow/answers.ts`, `builder.ts`, `plan.ts` | The builder's state machine, its answers as a version 4 record, the plan screen |
| `cli/src/config/v4.ts` | Schema version 4: types, validation, compatibility rules, serverless refusals |
| `cli/src/config/normalize.ts` | Versions 1 to 3 read and normalised to version 4, with notices |
| `cli/src/config/schema.ts`, `view.ts` | The 1.x-shaped engine view the composer reads, built from the version 4 record |
| `cli/src/config/capabilities.ts` | The 29 capabilities, implication closure, serverless applicability |
| `cli/src/config/transition.ts` | Which template folder serves each 2.0 module ID; what this build cannot compose yet |
| `cli/src/config/load.ts` | Read configuration JSON |
| `cli/src/config/resolver.ts` | Convert validated configuration to ordered module IDs |
| `cli/src/foundation/` | The architecture record, the agent files rendered from it, the enforcement configs, the architecture checks and `explain`; `adopted.ts` reads what a project had when it was adopted, `pythonTool.ts` turns text written for PDM into uv's |
| `cli/src/generators/` | `add resource`, `endpoint`, `function`, `internal`, `rpc`, `job`, `migration` for every backend |
| `cli/src/verify/` | `praxiflow verify`: static, tests and runtime steps, capability probes |
| `cli/src/adopt/` | `praxiflow adopt`, what is the same for every stack: the command (`adopt.ts`), which stack a repository is (`detect.ts`, `registry.ts`), the stages and their checks (`stages.ts`, `handover.ts`), what the move did to the business logic (`logic.ts`, `functions.ts`, `logicTypescript.ts`), and helpers for the stacks: the copy and database the code runs with (`sandbox.ts`), the behaviour tests (`behaviour.ts`, `answers.ts`), an HTTP server with PostgreSQL (`server.ts`), `package.json` (`node.ts`), a project in a folder (`folder.ts`) |
| `cli/src/adopt/stack.ts`, `cli/src/adopt/stacks/` | The interface one adoptable stack implements, and one folder per stack with its line in `index.ts`: today `express/` (`settings.ts` lists the limits that come with Praxis's own files), `express-web/` (Express with a frontend: it uses the functions of `express/` for the backend, and `same.ts` and `build.ts` compare the frontend), `supabase/` (`database.ts` reads and compares the whole database, `local.ts` runs a Supabase of its own, `toml.ts` reads `config.toml`, `checks.ts` compares settings, functions and commands), `convex/` (`detect.ts` and `functions.ts` read the project, `backend.ts` runs a local backend, `contract.ts` compares what it offers, `statements.ts` compares the code statement by statement, `foundation.ts` fits the template), `gin/` (a reader for Go, detection, the checks, the comparison of the schema and of the settings, and the steps) and `django/` (a reader for Python and its URLconfs, what the running project says about its tables, addresses and settings, and the steps). The brief for more is `docs/superpowers/specs/2026-12-30-adopt-stacks.md` |
| `cli/src/composer/manifest.ts` | Manifest type system |
| `cli/src/composer/compose.ts` | Atomic overlays, patches, packages, env, and token replacement |
| `cli/src/generator/generate.ts` | Resolve, compose, optionally install and initialize Git |
| `cli/src/lifecycle/` | `add`, `doctor` (and `doctor --fix`, `--architecture`), `diff`, `upgrade`, `sync`, `explain`, `status` and `client` for existing projects; `fingerprints.ts` (the per-file record that keeps them exact across versions), `framework.ts` (the rules for files frameworks rewrite, which each frontend manifest lists under `rewrites`) and `goProject.ts` (a Go project's own module path and migration tool in what Praxis writes) ([After day one](extending-generated-projects.md#after-day-one-add-doctor-diff-and-client)) |
| `cli/module-changelog.json` | Known defects in already-generated modules, read by `praxiflow doctor`, with the repairs `doctor --fix` applies |
| `cli/src/agentDocs/` | The 1.x agent-file renderer, kept for frontend-only projects and the anchors documentation; backends get their agent files from `cli/src/foundation/` |
| `cli/src/ui/` | UI catalog, gallery server, browser/terminal selection |
| `cli/src/view/` | `praxiflow view`: the read-only project dashboard on 127.0.0.1. `data.ts` assembles what the page draws, with `features.ts` (the project feature by feature) and `activity.ts` (Git); `history.ts` keeps counts and verify runs in the person's state folder; `server.ts` serves it; `types.ts` is what the server and the page say to each other |
| `cli/gallery-app/` | The two pages Praxis opens on the person's own machine, on shadcn/ui: the template gallery (`app/page.tsx`) and `praxiflow view` (`app/view/`). `components/ui/` holds the shadcn components (`components.json` pins their style); `ui:gallery` builds both into `cli/templates/ui.catalog/gallery/`, which is committed, and `cli/src/ui/pages.ts` serves them |
| `cli/templates/` | Bundled manifest modules and generated UI artifacts |
| `cli/scripts/ui/` | Authoring/generation pipeline for the landing-page templates |
| `cli/scripts/runtime/` | Runtime harness: generate, install, start and probe; the capability specs; infrastructure validation; determinism |
| `cli/tests/` | Unit, integration, generation matrix, accessibility, and package tests |

## Template naming families

| Prefix | Examples | Role |
| --- | --- | --- |
| `base.` | `base.workspace` | Root structure for full-stack server outputs (module ID `workspace.fullstack`) |
| `frontend.` | `frontend.next`, `frontend.vue` | Framework scaffold |
| `styling.` | `styling.tailwind-shadcn` | Cross-framework styling primitives |
| `ui.` | `ui.omni` | Landing-page template that replaces the starter page |
| `auth.` | `auth.clerk`, `auth.self-hosted` | Authentication integration (`auth.self-hosted` serves `auth.jwt`) |
| `cache.` | `cache.redis` | Express's redis-cache (module ID `capability.redis-cache`) |
| `deployment.` | `deployment.docker` | Deployment artifacts |
| `server.` | `server.express`, `server.django`, `server.gin` | Server stacks on the 2.0 layout contract (they replaced `pro.core`, `pro.django` and `pro.gin`, whose IDs stay readable for 1.x projects) |
| `pro.capability.` | `pro.capability.kafka` | A capability (module ID `capability.<id>`), one overlay per stack and platform; the folder keeps its 1.x name |
| `serverless.` | `serverless.convex`, `serverless.supabase` | Serverless platforms |
| `foundation.` | `foundation.core`, `foundation.design` | The architecture record, agent files and enforcement config, composed last; the design and agent kit (skills, agent guides, design decisions) every frontend gets |
| `infra.` | `infra.compose`, `infra.kubernetes`, `infra.terraform.aws` | Language-neutral Compose, Kubernetes and Terraform for every server stack |

## Files generated by tooling

Each `cli/templates/ui.<style>/` module is a hand-written core, tokens and prose plus what `npm --workspace cli run ui:sync` generates from them, its media is in `web/public/templates-media/<style>/`, and `cli/templates/ui.catalog/` is generated by `ui:previews` and `ui:gallery`. `ui:verify` proves committed artifacts are current.

Generated application directories are disposable test fixtures unless a test explicitly preserves them for failure diagnosis. Do not treat `cli/dist/` as source; it is rebuilt from TypeScript.
