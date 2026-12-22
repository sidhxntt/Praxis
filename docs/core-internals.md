# Praxis Core Internals

Core Internals documents the code that interprets intent, writes repositories, and keeps them on their architecture afterwards (`foundation`, `generators`, `verify`, `lifecycle`, `mcp`). It does not describe the generated application's runtime except where that boundary is necessary to explain composition.

```mermaid
flowchart TD
    CLI[cli/command] --> Workflow[workflow/runCreate]
    Workflow --> Config[config: schema v4, normalisation of v1 to v3]
    Config --> Resolver[config/resolver]
    Resolver --> Manifests[templates/*/manifest.json]
    Manifests --> Composer[composer/compose]
    Composer --> Foundation[foundation: record, agent files, enforcement]
    Foundation --> Output[generated repository]
    Output --> Lifecycle[lifecycle, generators, verify, mcp]
    Tests[contract and matrix tests] --> CLI
    Tests --> Resolver
    Tests --> Composer
```

## Reading order

1. [System architecture](architecture.md) for repository and trust boundaries.
2. [Repository map](repository-map.md) for ownership.
3. [Code architecture](code-architecture.md) for typed abstractions and dependency direction.
4. [Generation pipeline](generation-pipeline.md) for execution order and failure behavior.
5. [Manifest system](manifest-system.md) for overlays, selectors, packages, environment, and patches.
6. [UI templates](ui-templates.md) for the separately generated visual-template artifacts.
7. [Testing](testing.md) for evidence requirements.

## Core invariants

- Configuration is validated before module resolution.
- Module order is deterministic.
- Manifest paths cannot escape approved template or staging roots.
- Composition writes to a sibling staging directory and never leaves a partial destination.
- Package/script conflicts fail rather than silently selecting a winner.
- Generated outputs do not import Praxis at runtime.
- Requested and resolved capabilities remain separately recorded; resolved is recomputed, never trusted.
- Writing a record always produces schema version 4; versions 1 to 3 are read and normalised.
- The same version and configuration write byte-identical output (`cli/scripts/runtime/determinism.mjs`).

## Authoritative entry points

- CLI parser: [`cli/src/cli/command.ts`](../cli/src/cli/command.ts)
- Workflow: [`cli/src/workflow/runCreate.ts`](../cli/src/workflow/runCreate.ts)
- Schema: [`cli/src/config/schema.ts`](../cli/src/config/schema.ts)
- Resolver: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Normalisation of 1.x records: [`cli/src/config/normalize.ts`](../cli/src/config/normalize.ts)
- Capability closure: [`cli/src/config/capabilities.ts`](../cli/src/config/capabilities.ts)
- Foundation library: [`cli/src/foundation/`](../cli/src/foundation/)
- Generators and verify: [`cli/src/generators/`](../cli/src/generators/), [`cli/src/verify/`](../cli/src/verify/)
- Composer: [`cli/src/composer/compose.ts`](../cli/src/composer/compose.ts)
- Manifest types: [`cli/src/composer/manifest.ts`](../cli/src/composer/manifest.ts)

For generated runtime behavior, continue to [Praxis Template Architecture](template-architecture.md).
