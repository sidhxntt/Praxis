# Praxis documentation

**Praxis is the architecture foundation for agentic development.** The `praxiflow` CLI gives a project, and the people and coding agents working on it, one deliberate, documented, production-ready architecture, and keeps it enforced after day one. You choose the architecture once; agents build features inside it instead of inventing a new one on every prompt.

The output is ordinary framework code (Express, Django, Gin, Convex or Supabase, with a Next.js, Vite React, Vue, Astro or Angular frontend) that your team owns. Praxis is not a runtime dependency of generated applications: delete it and the project still builds, runs and deploys.

**[User documentation](https://praxissflow.netlify.app/docs):** how to install Praxis, create and grow a project, deploy it and fix errors. Its source is [`web/docs/`](../web/docs/).

Markdown in `docs/` explains how Praxis and its templates work, and is the source of truth for the [Praxis GitHub Wiki](https://github.com/sidhxntt/Praxis/wiki).

## The mental model

```mermaid
flowchart LR
    Intent[CLI answers or praxis.config.json] --> Arch{Architecture}
    Arch -->|server| Server[Express, Django or Gin + PostgreSQL]
    Arch -->|serverless| Serverless[Convex or Supabase]
    Server --> Compose[Compose modules in staging]
    Serverless --> Compose
    Compose --> Output[Standalone repository]
    Output --> Record[praxis.architecture.json]
    Record --> Agents[AGENTS.md, generators, verify, enforcement, MCP]
    Agents -->|sync, verify, doctor| Output
    Output -. no Praxis runtime dependency .-> Praxis[Praxis source repository]
```

Architecture is the first question: **server** (TypeScript + Express, Python + Django/DRF or Go + Gin, each with PostgreSQL) or **serverless** (Convex or Supabase). Every backend gets the full production baseline; there is no thin variant and no separate production tier. The resolver turns the answers into ordered modules, the composer writes them in a staging folder and publishes only a complete project, and `foundation.core` writes the machine-readable architecture record that the agent files, the generators and the enforcement configs are built from.

## Start here

| You want to | Read |
| --- | --- |
| Understand what Praxis is and why | [Overview](overview.md) |
| See the rules every backend follows | [Backend layout contract](layout-contract.md) |
| Pick a backend | [Server backends](server-backends.md), [Serverless architecture](serverless-architecture.md), [Backend comparison](generated-backends.md) |
| Pick capabilities | [Capabilities per stack and platform](capability-architecture.md) |
| Create your first project | [Quickstart](https://praxissflow.netlify.app/docs/get-started/quickstart) |
| Set up your coding agent to build with Praxis | [Use Praxis with your agent](using-with-agents.md) |
| Work in a generated project with an agent | [Agent foundation](agent-foundation.md), [CLI commands and exit codes](cli-commands.md), [Extension guide](extending-generated-projects.md) |
| Move a project from Praxis 1.x | [Migration from 1.x](migration-from-1x.md) |
| Know what stops an agent going wrong | [Guardrails for coding agents](guardrails.md) |
| Know what Praxis does not do, and the licence | [Limits and disclaimers](limits-and-disclaimers.md), [Licence](licence.md) |
| Check the claim that agents do better on Praxis | [Agent evaluation](agent-evaluation.md) |

## Two documentation domains

### Praxis Core Internals

Read the [core overview](core-internals.md) when changing Praxis itself. It covers the repository, the CLI, schema version 4, the resolver, capability closure, manifests, the composer, the foundation library, the UI authoring pipeline, tests and Wiki publication.

### Praxis Template Architecture

Read the [template overview](template-architecture.md) when working in or changing generated applications. It covers the project shapes, the five backends on the layout contract, the frontends, capability wiring, Docker Compose, Kubernetes and Terraform.

The boundary matters: Core explains **how Praxis decides and writes**; Templates explain **how the written application runs**.

## One product, five backends

| | Server | Serverless |
| --- | --- | --- |
| Backends | TypeScript + Express, Python + Django/DRF, Go + Gin | Convex, Supabase |
| Data | PostgreSQL, migrations in the repository | the platform's database: Convex tables, Supabase PostgreSQL with RLS |
| Layout | the [backend layout contract](layout-contract.md): composition root, config, platform, http, modules, jobs, db | the platform's own folders, with the same conventions (contracts, typed config, one error envelope, tests, enforcement) |
| Capabilities | all 29 on every stack ([matrix](capability-architecture.md)) | the ones that apply to the platform; the rest are refused with a reason |
| Local run | `docker compose up --wait` | `npx convex dev`, `supabase start` |
| Infrastructure | Compose always; Kubernetes and Terraform (AWS, Azure, GCP) when chosen | the platform deploys |
| Agent foundation | `praxis.architecture.json`, agent files, generators, `verify`, enforcement, `sync`, `explain`, `status`, MCP | the same |
| Licence and price | [PolyForm Shield 1.0.0](licence.md), free | the same |

## Choose your path

- **Evaluating Praxis:** [Overview](overview.md) → [Backend layout contract](layout-contract.md) → [Agent foundation](agent-foundation.md) → [Backend comparison](generated-backends.md).
- **Using a generated repository:** [Template architecture](template-architecture.md) → the page for your stack → [Agent foundation](agent-foundation.md) → [CLI commands](cli-commands.md) (`status`, `verify`, `sync`, `explain`, generators, exit codes).
- **Upgrading from Praxis 1.x:** [Migration from 1.x](migration-from-1x.md).
- **Changing the generator:** [Core internals](core-internals.md) → [code architecture](code-architecture.md) → [generation pipeline](generation-pipeline.md) → [testing](testing.md).
- **Coding agent working on templates:** start with the [Template Agent Guide](template-agent-guide.md), then resolve the exact context bundle.
- **Publishing documentation:** [Wiki publishing](wiki-publishing.md).

## Accuracy contract

- Pages describe implemented behavior and link to authoritative source or contract tests. Where this build cannot create a combination yet, the page says so; `praxiflow options` lists every such case with its reason (`constraints.notAvailableYet`).
- A template directory existing does not mean every project selects it; the resolver and manifest selectors decide output.
- Requested capabilities and resolved capabilities are distinct.
- Docker Compose, Kubernetes, and Terraform are related outputs with different lifecycle ownership.
- The Wiki routes understanding; source and executable tests remain the final evidence.
