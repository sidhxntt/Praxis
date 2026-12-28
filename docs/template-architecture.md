# Praxis Template Architecture

Template Architecture documents the repositories Praxis produces: file ownership, framework entry points, request flow, dependency construction, capability integration, process lifecycle, infrastructure topology, and the agent foundation every backend carries.

```mermaid
flowchart LR
    Config[praxis.config.json] --> Modules[resolved template modules]
    Modules --> Files[framework-native source on the layout contract]
    Modules --> Runtime[dependency and lifecycle wiring]
    Modules --> Compose[Docker Compose, server stacks]
    Modules --> K8s[Kubernetes when selected]
    Modules --> TF[Terraform when selected]
    Modules --> Record[praxis.architecture.json and agent files]
```

## Architecture first

- [Backend layout contract](layout-contract.md): the layers, rules, anchors and shared conventions every server stack follows.
- [Project shapes and deploy targets](project-shapes.md): frontend, backend and full-stack, and how Vercel, Netlify, Railway, Render and Docker attach.
- [Agent foundation](agent-foundation.md): the architecture record, generators, `verify`, enforcement, `sync`, `explain`, `status` and MCP.

## Server backends

- [Server backends](server-backends.md): what the three stacks share and where they differ
- [Express architecture](express-architecture.md) (the reference implementation)
- [Django/DRF architecture](django-architecture.md)
- [Go/Gin architecture](gin-architecture.md)
- [Capabilities per stack and platform](capability-architecture.md)
- [Docker Compose](compose-architecture.md), [Kubernetes](kubernetes-architecture.md), [Terraform](terraform-architecture.md)

Every server backend has PostgreSQL, the production baseline and a local Compose topology. Selected capabilities add stack-specific code and may add Compose, Kubernetes or Terraform resources. Terraform requires a chosen cloud.

## Serverless backends

- [Serverless architecture (Convex, Supabase)](serverless-architecture.md)

Serverless projects follow the same conventions (contracts, typed config, one error envelope, tests, environments, CI, agent files, enforcement) in the folders the platform dictates.

## Frontends and full-stack

- [Frontend architecture](standard-frontend-architecture.md): Next.js, Vite React, Vue, Astro and Angular, the production baseline, landing-page templates
- [Full-stack workspace architecture](fullstack-architecture.md)

## Working safely

Use the [extension guide](extending-generated-projects.md) and the [CLI commands](cli-commands.md) when modifying an output. Agents changing templates must start with the [Template Agent Guide](template-agent-guide.md) and load the bounded context returned by `scripts/resolve-template-context.mjs`.

## Generator boundary

Template modules are selected and composed by Praxis Core, but the output runs without Praxis. To understand selection or patch mechanics, use [Core Internals](core-internals.md); to understand runtime behavior, remain in this domain.
