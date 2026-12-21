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
    Resolver --> Schema
    Resolver --> Pro[config/pro.ts]
    Generator --> Composer[composer/compose.ts]
    Composer --> Manifest[composer/manifest.ts]
    Composer --> Templates[(templates/*/manifest.json)]
```

Lower layers do not import the interactive workflow. The composer knows how to apply modules but not why a module was selected. The resolver knows selection policy but not filesystem implementation.

## Core types and abstractions

### `ParsedCommand`

Defined in [`cli/src/cli/command.ts`](../cli/src/cli/command.ts), this discriminated union separates help, version, `schema`, `options`, `propose`, `mcp` and create behavior. Create commands carry mode (`custom`, `quick`, `config`, or `flags` when answer flags are given), optional project/config paths, the answer flags, dependency-install and Git intent, and the `json` and `dryRun` switches.

### `PraxisConfig`

Defined in [`cli/src/config/schema.ts`](../cli/src/config/schema.ts), it is a union of:

- the standard configuration for frontend/backend/fullstack;
- `ProPraxisConfig` for `pro-backend`.

Praxis writes `schemaVersion` 3 for both; files with version 1 (Flow) or 2 (Pro) are still read. Validation rejects unknown keys and unsupported combinations before resolution. Schema migration keeps older version-1 cache-less configurations compatible by normalizing them to `cache: "none"`.

### The question catalog

[`cli/src/cli/catalog.ts`](../cli/src/cli/catalog.ts) holds every builder question as data: flag, values with descriptions, defaults, the combination rules in prose (`RULES`) and as data (`CONSTRAINTS`), and the Pro capability groups the builder asks (`PRO_CAPABILITY_GROUPS`). `--help`, `praxiflow options`, the JSON Schema, the MCP server, the interactive Pro prompts and the website's questionnaire (through `web/lib/cli-options.json`) all read it.

### `ProConfig` and capability closure

[`cli/src/config/pro.ts`](../cli/src/config/pro.ts) owns the canonical capability order and implication graph. `resolveProCapabilities()` recursively adds prerequisites, deduplicates them, and returns canonical order. Validation recomputes the closure and rejects forged or stale `resolvedCapabilities`.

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
| `runCli` | `ParsedCommand` | Routes help/create |
| `runCreate` | create command | Coordinates prompts, the plan and its confirmation, step progress, next steps |
| `answersToConfig` | standard answers | Validated standard config |
| `proAnswersToConfig` | Pro answers | Requested/resolved Pro config |
| `validateConfig` | unknown value | Narrowed `PraxisConfig` or error |
| `resolveModules` | validated config | Ordered module IDs |
| `composeProject` | config, modules, paths | Atomically materialized source tree |
| `generateProject` | config, cwd | Destination path after optional install/Git init; reports each step to `progress` |
| `describeConfig`, `humanNextSteps`, `configToCommand` | validated config | The plan, the next steps and the same project as answer flags, for people ([`workflow/summary.ts`](../cli/src/workflow/summary.ts)) |
| `formatErrorForPeople` | error, argv | The message plus the command that fixes it ([`cli/errorHints.ts`](../cli/src/cli/errorHints.ts)); `--json` keeps the bare message |
| `resolveUiStyle` | gallery/terminal interaction | Canonical UI style ID |

## Extension recipe

Adding a new standard option normally requires coordinated changes to:

1. schema types and validation;
2. interactive answers and configuration conversion;
3. resolver module selection;
4. one or more manifests and source overlays;
5. generation and package-content tests;
6. documentation.

Adding a Pro capability also requires registering it in canonical order, defining implications if any, implementing both stack variants or explicitly stack-selecting contributions, and extending Compose/Kubernetes/Terraform wiring when the capability has infrastructure.

## Legacy boundary

The branch-cloning generator (`cli/src/prompts/`, `cli/src/utils/`, `cli/src/controllers/`, `cli/src/legacy/`) and its `chalk-animation` splash were removed: nothing called them, and the splash's ESM-only dependency crashed the CommonJS build on Node 20 before 20.19. All generation behavior enters through the configuration/resolver/manifest pipeline.

