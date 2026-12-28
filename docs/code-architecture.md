# Code-level architecture

Praxis favors functions and discriminated unions over a class hierarchy. The important abstractions are typed boundaries: parsed commands, configuration variants, module manifests, selectors, and injected workflow dependencies. The manifest-driven pipeline described here is the only generation path; the legacy installer classes were removed (see [Legacy boundary](#legacy-boundary)).

## Dependency direction

```mermaid
flowchart TD
    Index[index.ts] --> Run[cli/run.ts]
    Run --> Workflow[workflow/runCreate.ts]
    Workflow --> Answers[workflow/answers.ts]
    Workflow --> Schema[config/schema.ts]
    Workflow --> UI[ui/resolveUi.ts]
    Workflow --> Generator[generator/generate.ts]
    Generator --> Resolver[config/resolver.ts]
    Resolver --> Normalize[config/normalize.ts]
    Resolver --> Caps[config/capabilities.ts]
    Resolver --> Transition[config/transition.ts]
    Generator --> Composer[composer/compose.ts]
    Generator --> Foundation[foundation/: record, agent files, enforcement]
    Composer --> Manifest[composer/manifest.ts]
    Composer --> Templates[(templates/*/manifest.json)]
```

Lower layers do not import the interactive workflow. The composer knows how to apply modules but not why a module was selected. The resolver knows selection policy but not filesystem implementation.

## Core types and abstractions

### `ParsedCommand`

Defined in [`cli/src/cli/command.ts`](../cli/src/cli/command.ts), this discriminated union separates help, version, `schema`, `options`, `propose`, `completion`, `mcp`, `verify` and create behavior (the other commands run inside a project, such as `add` and `doctor`, are parsed in [`cli/src/lifecycle/cli.ts`](../cli/src/lifecycle/cli.ts)). Create commands carry mode (`custom`, `quick`, `config`, or `flags` when answer flags are given), optional project/config paths, the answer flags, dependency-install and Git intent, and the `json` and `dryRun` switches.

### `PraxisConfig`

The record Praxis writes is `PraxisConfigV4` ([`cli/src/config/v4.ts`](../cli/src/config/v4.ts)): a `shape`, a `backend` that is a discriminated union on `architecture` (server: `stack`, `database`, `auth`, `capabilities`, `infrastructure`, `deployment`; serverless: `platform`, `auth`, `capabilities`, `environments`), and a `frontend` with its own deployment. `parseConfigV4` validates it: unknown keys, unsupported combinations and capabilities a platform refuses stop here, each with the reason.

Versions 1, 2 and 3 are still read. [`cli/src/config/normalize.ts`](../cli/src/config/normalize.ts) (`normalizeConfig`, `legacyToV4`) converts a whole 1.x record to version 4 with notices (MongoDB, Memcached, a JavaScript backend); merging field by field across versions is never done. Writing always produces version 4.

Inside the engine, the composer, the agent files and the lifecycle commands still read a 1.x-shaped view (`PraxisConfig`, [`cli/src/config/schema.ts`](../cli/src/config/schema.ts)) built from the version 4 record by `toEngineConfig` ([`cli/src/config/view.ts`](../cli/src/config/view.ts)), so generation stayed byte-identical while the record changed.

### The question catalog

[`cli/src/cli/catalog.ts`](../cli/src/cli/catalog.ts) holds every builder question as data: flag, values with descriptions, defaults, the combination rules in prose (`RULES`) and as data (`CONSTRAINTS`), and the capability groups the builder asks. `--help`, `praxiflow options`, the JSON Schema, the MCP server, the interactive builder and the website's questionnaire (through `web/lib/cli-options.json`) all read it.

### Capability closure

[`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts) owns the 29 capabilities, their canonical order, the implication graph and the serverless refusals. `resolveCapabilities()` recursively adds prerequisites, deduplicates them, and returns canonical order. Validation recomputes the closure and rejects forged or stale `capabilities.resolved`.

### What this build can compose

[`cli/src/config/transition.ts`](../cli/src/config/transition.ts) maps each 2.0 module ID to the template folder that serves it, and lists the combinations this build cannot compose yet (`PENDING`). A configuration that needs one stops with `NotAvailableYetError` (exit code 2, `--json` code `not_available`) before anything is written.

### `TemplateManifest`

[`cli/src/composer/manifest.ts`](../cli/src/composer/manifest.ts) defines four contribution types:

- `OverlayDefinition`
- `PackageContribution`
- `EnvironmentContribution`
- `PatchDefinition`

Each extends the same optional selector vocabulary. This keeps conditional behavior declarative and testable.

### `CreateDependencies`

[`cli/src/workflow/runCreate.ts`](../cli/src/workflow/runCreate.ts) injects the one-line welcome, configuration resolution, and generation functions into `runCreate`. Tests can verify orchestration without performing real filesystem generation.

## Responsibilities by function

| Function | Input | Output / effect |
| --- | --- | --- |
| `parseCommand` | argv | `ParsedCommand` |
| `runCli` | argv | Parses and routes the command; with `--json`, prints errors as one document |
| `runCreate` | create command | Coordinates prompts, the plan and its confirmation, step progress, next steps |
| `answersToRecord`, `answersToConfig` | builder answers | A version 4 record; its engine view |
| `applyAnswers` | answer flags, a base | The flags laid over the defaults, with deprecation notices |
| `normalizeConfig` | any record, versions 1 to 4 | A version 4 record and the notices |
| `parseConfigV4` | unknown value | A validated `PraxisConfigV4` or an error |
| `resolveModuleIds` | config | The 2.0 module IDs `praxis.config.json` records |
| `resolveModules` | config | The template folders the composer applies, in order |
| `composeProject` | config, modules, paths | Atomically materialized source tree |
| `generateProject` | config, cwd | Destination path after optional install/Git init; reports each step to `progress` |
| `describeConfig`, `humanNextSteps`, `configToCommand` | validated config | The plan, the next steps and the same project as answer flags, for people ([`workflow/summary.ts`](../cli/src/workflow/summary.ts)) |
| `formatErrorForPeople` | error, argv | The message plus the command that fixes it ([`cli/errorHints.ts`](../cli/src/cli/errorHints.ts)); `--json` keeps the bare message |
| `resolveUiStyle` | gallery/terminal interaction | Canonical UI style ID |

## Extension recipe

Adding a new option normally requires coordinated changes to:

1. schema types and validation;
2. interactive answers and configuration conversion;
3. resolver module selection;
4. one or more manifests and source overlays;
5. generation and package-content tests;
6. documentation.

Adding a capability also requires registering it in canonical order, defining implications if any, an overlay for every server stack (and every platform it applies to, or a refusal with its reason), its parameters in the shared Compose, Kubernetes and Terraform templates when it has infrastructure, and a behavioural spec in `cli/scripts/runtime/capabilities/`.

## Legacy boundary

The branch-cloning generator (`cli/src/prompts/`, `cli/src/utils/`, `cli/src/controllers/`, `cli/src/legacy/`) and its `chalk-animation` splash were removed: nothing called them, and the splash's ESM-only dependency crashed the CommonJS build on Node 20 before 20.19. All generation behavior enters through the configuration/resolver/manifest pipeline.

