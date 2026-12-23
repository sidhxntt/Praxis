# Agent guide

This page is a deterministic orientation path for Claude, Codex, and other coding agents working on Praxis itself. Treat repository state and tests as authoritative; documentation narrows where to inspect but does not replace inspection.

An agent working in a project Praxis generated does not need this page: that project carries its own `AGENTS.md`, `ARCHITECTURE.md` and `CLAUDE.md` (see [Agent files in generated projects](extending-generated-projects.md#agent-files-in-generated-projects)), and `praxiflow add`, `doctor` and `diff` work inside it. To create a project, an agent can use the answer flags with `--json` and `--dry-run`, `praxiflow mcp`, or the Claude Code plugin in [`plugin/`](../plugin/README.md).

For any generated-template task, the mandatory entry point is the [Template Agent Guide](template-agent-guide.md). Resolve the exact bounded context from `praxis.config.json` instead of attempting to load the whole Wiki indiscriminately.

## Prompt for a new agent session

Use the following prompt when starting Codex, Claude Code, or another coding agent inside a Praxis checkout. Replace the config path and final task before sending it:

```text
Read `docs/template-agent-guide.md` completely before taking action.

Resolve the exact bounded template context with:
node scripts/resolve-template-context.mjs --config <path-to-praxis.config.json>

Read every architecture page returned by the resolver, inspect every returned authoritative source and contract test, and do not infer behavior from directory names alone. State the loaded bundle IDs and the behavior boundary before editing. Preserve the guide's invariants, make the smallest source-of-truth change, and run every returned verification command before claiming completion.

Task: <describe the requested change, diagnosis, or review>
```

If no generated `praxis.config.json` exists, resolve explicit concerns with repeated `--bundle <id>` arguments instead:

```text
Read `docs/template-agent-guide.md` completely. Run:
node scripts/resolve-template-context.mjs --bundle <id> --bundle <id>

Read every returned page, source, and contract test. State the loaded bundles and scope, perform the task, and run every returned verification command.

Task: <describe the requested change, diagnosis, or review>
```

Do not ask an agent to load the entire Wiki into context. The resolver expands prerequisites and returns the smallest complete bundle for the selected stack and capabilities. This reduces irrelevant context while keeping configuration, resolver order, manifests, overlays, patches, runtime paths, and tests aligned.

For a GitHub-only session without a checkout, use this prompt:

```text
Begin at https://github.com/sidhxntt/Praxis/wiki/Template-Agent-Guide and follow its bounded-context workflow. Inspect the linked files on the main branch and treat source plus tests as authoritative. State the loaded context before editing or reviewing, and report the verification evidence with the result.

Task: <describe the requested change, diagnosis, or review>
```

For non-template work, start with the README, inspect repository status, route the task to the owning directory, preserve unrelated changes, and run the owning package's focused tests and build.

## First five minutes

1. Read [`README.md`](../README.md) for supported product surface.
2. Read [Terminology](terminology.md), [Architecture](architecture.md), and [Code architecture](code-architecture.md).
3. Inspect `git status` before editing; this repository may be shared by concurrent sessions.
4. Identify whether the task belongs to `cli/`, `web/`, `docs/`, or root orchestration.
5. For generation behavior, trace configuration → resolver → selected manifests → composer → tests.

## Task routing

| Task | Start here | Then inspect |
| --- | --- | --- |
| Add/change CLI option | `cli/src/cli/command.ts`, `runCreate.ts` | schema, answers, help tests |
| Add a frontend framework or provider | `cli/src/config/v4.ts`, `cli/src/cli/catalog.ts` | resolver, matching template manifests, matrix tests |
| Add or change a capability | `cli/src/config/capabilities.ts` | resolver, the capability module's overlay per stack and platform, Compose/K8s/Terraform parameters, the capability spec, generator tests |
| Change a backend's layout or rules | `cli/src/foundation/stacks.ts` | the stack template, enforcement config, `doctor --architecture` checks, foundation snapshots |
| Fix generated file | output `praxis.config.json` | resolved modules, overlay source, all patches targeting file |
| Change UI style | `cli/scripts/ui/` | generated `ui.<style>`, previews, UI quality/matrix tests |
| Change local gallery | `cli/src/ui/` | `templates/ui.catalog`, gallery browser tests |
| Change website | `web/` | `web/package.json`, `web/lib/cli-options.json` (`npm run web:options`), web build |
| Change Wiki | `docs/` | renderer, link checker, Wiki workflow |

## Generation trace algorithm

When asked “where did this generated code come from?”:

1. Validate/read the output's `praxis.config.json`.
2. Apply [`resolveModules`](../cli/src/config/resolver.ts) mentally or in a focused test.
3. Preserve module order.
4. For each module, filter manifest entries using AND selector semantics.
5. Map `root`/`frontend`/`backend` scope for the project type.
6. Find the first overlay that creates the file.
7. Find later overlays with `replace: true` and patches targeting it.
8. Include merged package/env contributions.
9. Confirm the conclusion with an existing or new generation test.

## Invariants not to break

- Validate before resolution and composition.
- Do not overwrite existing destination directories.
- Keep composition atomic and confined to staging/output roots.
- Keep module order deterministic.
- Reject dependency/script conflicts rather than silently winning.
- Make replacement explicit.
- Preserve reusable patch anchors when later modules depend on them.
- Record effective configuration in every output.
- Keep requested and resolved capabilities distinct.
- Do not add Angular JavaScript output.
- Do not hand-edit generated UI matrices as the primary change.
- Do not include UI authoring design sources in the published npm package.
- Do not describe the legacy branch-per-template starters as architecture; every backend lives in `cli/templates`.

## Common reasoning mistakes

### “Every template generates a backend”

False. `frontend` has no backend. `backend` and `fullstack` have a server stack (Express, Django or Gin) or a serverless platform (Convex or Supabase); a 1.x `pro-backend` record reads as a Django or Gin backend. UI templates only replace frontend landing-page files.

### “A module directory means it is active”

False. Only resolver-selected modules and matching manifest entries contribute.

### “A capability is one file”

Usually false. A capability can span application code, env keys, package dependencies, Compose patches, Kubernetes resources, Terraform, tests, and docs.

### “Generated code uses a Praxis runtime”

False. Praxis writes standalone framework code; the CLI is not a runtime dependency.

### “Fix the generated artifact directly”

Often wrong. For UI artifacts, fix the canonical renderer/profile. For manifest outputs, fix the owning overlay or patch. Add a regression test at the source boundary.

## Safe change checklist

1. State the intended supported configuration(s).
2. Add/adjust a failing focused test.
3. Make the smallest source-of-truth change.
4. Generate a representative project and inspect the real files.
5. Run the focused test and applicable toolchain build.
6. Run the full relevant matrix/gate from [Testing](testing.md).
7. Update docs if configuration, module ownership, generated topology, or extension rules changed.
8. Stage only files belonging to the task.

## Machine-readable anchors

Agents should prefer these stable data sources over prose lists:

- supported values: exported constants and types in `cli/src/config/v4.ts` and `cli/src/config/schema.ts`, and `praxiflow options --json`;
- capability order and implications: `cli/src/config/capabilities.ts`;
- a generated project's layers and rules: its `praxis.architecture.json`;
- UI style IDs/metadata: `cli/src/ui/catalog.ts` and `cli/templates/ui.catalog/catalog.json`;
- module declarations: `cli/templates/*/manifest.json`;
- published package allowlist: `cli/package.json#files`;
- CI truth: `.github/workflows/ci.yml`, `ui-matrix.yml`, `flow-output.yml` (the frontend and Express output audit), `generated-runtime.yml` and `heroes-browser.yml`.
