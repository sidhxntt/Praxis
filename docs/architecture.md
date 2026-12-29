# Praxis system architecture

## Repository boundaries

```mermaid
flowchart TB
    Root[Root npm workspace] --> CLI[cli / publishable praxiflow package]
    Root --> Web[web / Next.js product website]
    Root --> Docs[docs / documentation source]
    CLI --> Src[src / generator implementation]
    CLI --> Templates[templates / manifest modules]
    CLI --> UITools[scripts/ui / UI artifact pipeline]
    CLI --> Tests[tests / contracts and matrices]
    Docs --> Wiki[GitHub Wiki render]
```

The root workspace supplies shared commands and CI. `cli/` owns all code shipped to npm. `web/` is independently built and deployed. `docs/` describes both but is not included in the CLI package.

## Generation architecture

```mermaid
sequenceDiagram
    actor User
    participant Command as CLI parser
    participant Workflow as runCreate
    participant Schema as Config validation
    participant Resolver as resolveModules
    participant Composer as composeProject
    participant Modules as Template manifests
    participant FS as Destination filesystem

    User->>Command: arguments / interactive answers / JSON
    Command->>Workflow: parsed create command
    Workflow->>Schema: PraxisConfig
    Schema-->>Workflow: validated normalized intent
    Workflow->>Resolver: validated config
    Resolver-->>Workflow: ordered module IDs
    Workflow->>Composer: config + module IDs
    Composer->>Modules: load and validate manifests
    Composer->>FS: compose in sibling temporary directory
    Composer->>FS: write praxis.config.json and the agent files in it
    Composer->>FS: rename temporary directory atomically
    Workflow->>FS: dependency install and git init (unless skipped)
    Workflow-->>User: destination and next steps
```

## Architectural layers

| Layer | Responsibility | Must not do |
| --- | --- | --- |
| CLI parsing | Convert argv into a typed command | Resolve template files |
| Workflow | Ask questions and coordinate generation | Encode manifest file paths |
| Configuration | Validate supported intent and compatibility | Perform filesystem writes |
| Resolver | Choose an ordered module list | Copy or patch files |
| Manifest model | Describe conditional contributions | Execute arbitrary code from manifests |
| Composer | Apply selected declarations safely | Decide product policy |
| Post-generation | Install dependencies and initialize Git unless skipped | Change the validated selection |
| Lifecycle (`add`, `doctor`, `diff`, `upgrade`, `sync`, `explain`, `status`, `view`, `client`) | Apply one more module or feature to an existing project, compare it with its record, move it to a newer foundation | Replace or remove modules, or change the project type |
| Adoption (`adopt`) | Say whether an existing Express backend can move to the architecture, add files that do not exist, check each stage in a copy | Change, move or commit the project's code |
| UI tooling | Author and verify generated UI modules/previews | Run in generated applications |

## Trust and safety boundaries

- Configuration files are untrusted input and are validated before module resolution.
- Module identifiers must match a restricted pattern, and resolved paths are confined to their module or output root.
- Manifests are bundled, trusted product data; they are declarative and cannot invoke shell commands.
- Generation uses a sibling staging directory. Any composition error removes staging and leaves the destination absent.
- Existing destinations are rejected; creating a project never merges into or overwrites an application directory. An existing project is changed only by commands run on it: `praxiflow add` (one module, with the composer's rules, or feature code), `doctor --fix`, `sync` and `upgrade`, which all stage their writes and roll back on failure. `praxiflow adopt` is the one command for a project Praxis did not generate: it writes only files that are not there, and adds packages to `package.json`.
- Package installation and Git initialization happen only after source composition, by default, and are skipped with `--no-install` and `--no-git`. The tools are checked before composing, and a failed install or `git init` keeps the composed project and prints the command to finish.
- The local UI gallery binds to `127.0.0.1`, serves bundled assets from an allowlist, accepts a selection only with its per-session token and a matching `Origin`, and falls back to terminal selection.

## Generated-system boundaries

After generation, the output owns its runtime:

```mermaid
flowchart LR
    Praxis[Praxis CLI] -- writes, then add, doctor, diff and upgrade on request --> Repo[Generated repository]
    Repo --> PM[Chosen package/tool manager]
    Repo --> Runtime[Framework runtime]
    Repo --> Infra[Optional Docker/Kubernetes/Terraform]
    Praxis -. no runtime dependency .-> Runtime
```

The [Generated backends](generated-backends.md) page describes the internal runtime topology of each backend family.

## Current versus future

Everything above describes current code. Potential future additions—new stacks, richer manifest operations, hosted galleries, or remote template registries—must not be inferred from the generic abstractions. They require explicit schema, resolver, composition, tests, and documentation changes.

