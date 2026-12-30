# Praxis generation flow: beginner notes

This note explains what happens after a user chooses a project in the Praxis CLI, and what keeps the project on its architecture afterwards.

## The short version

```text
User choices
→ a schema version 4 configuration (in memory)
→ praxis.config.json (the intent record, when saved)
→ schema validation
→ resolver
→ ordered modules
→ manifest-driven composition in staging
→ the architecture record and agent files
→ generated project
```

Praxis does not clone a Git branch for a selected template. The CLI package already contains the maintained modules in `cli/templates/`. A configuration selects the modules that apply, and the composer assembles them.

## Walkthrough: what a user experiences

Imagine the user selects:

- a **full-stack** project
- the **server** architecture, with **TypeScript + Express**
- **Next.js** for the frontend
- **PostgreSQL** (every server backend has it) and **JWT** sign-in
- the **background jobs** capability
- **Docker** deployment

### 1. The CLI records the user's intent

The builder asks what you are building, then the architecture (server or serverless), then the stack or platform, authentication, capabilities and infrastructure, then the frontend and the package manager. The answers form a typed configuration in memory, so the CLI can work without writing a file until it needs to.

The same information can be supplied in, or saved as, `praxis.config.json`:

```json
{
  "schemaVersion": 4,
  "praxisVersion": "2.8.0",
  "name": "my-app",
  "shape": "fullstack",
  "backend": {
    "architecture": "server",
    "stack": "express",
    "database": "postgres",
    "auth": { "provider": "jwt", "social": false, "fineGrained": false },
    "capabilities": { "requested": ["background-jobs"], "resolved": ["jwt-auth", "redis-cache", "background-jobs"] },
    "infrastructure": { "kubernetes": false, "terraform": null },
    "deployment": ["docker"]
  },
  "frontend": { "framework": "next", "language": "typescript", "styling": "tailwind-shadcn", "ui": { "mode": "starter" }, "deployment": ["docker"] },
  "packageManager": "npm"
}
```

This file is the **intent record**. It describes the project the user asked for; it is not the generated source code and it is not a Git branch name. A generated project's copy also carries `$schema` and `modules`, the resolved module list, as provenance. `praxiflow schema` prints the full JSON Schema. Files written by Praxis 1.x (schema versions 1 to 3) are still read and converted to version 4.

### 2. Praxis validates the configuration

The schema checks that every choice is supported and that the combination makes sense. For example, an unsupported framework, a misspelled capability, Terraform without a cloud, or a capability the chosen serverless platform manages itself stops here with an error that names the reason.

Nothing is generated when validation fails. This prevents a partially configured repository.

### 3. The resolver selects implementation modules

`resolver.ts` converts the valid configuration into stable module IDs. For the example above:

```text
workspace.fullstack
server.express
database.postgres
auth.jwt
capability.redis-cache
capability.background-jobs
infra.compose
foundation.core
frontend.next
styling.tailwind-shadcn
deployment.docker
```

These IDs identify maintained modules inside `cli/templates/`. They are fixed implementation references, not dynamic template branches from Git.

### 4. Praxis orders the modules

Order is important because some modules build on others.

For example, the background-jobs capability needs Redis. The resolver adds `capability.redis-cache` and puts it before `capability.background-jobs`, so the Redis adapter, its environment keys and its Compose service exist before the worker integration is added. `foundation.core` comes after everything it describes, because it reads the resolved set to write the architecture record.

The same rule applies to patches: a stack must create a file with its `@praxis:` anchors before a capability can patch that file.

### 5. The composer applies manifests

Each module has a `manifest.json`. The composer reads those manifests in resolver order and can:

- copy framework-native source files (**overlays**);
- merge dependencies and scripts (**package contributions**);
- add values to `.env.example` (**environment contributions**);
- integrate features at declared anchors (**patches**).

For example, `server.express` provides the backend layout and its production baseline (config, platform adapters with PostgreSQL, the HTTP layer, health probes, the OpenAPI contract, the Dockerfile and CI), the background-jobs capability adds the queue adapter and the worker, and Docker adds the frontend's image.

### 6. Composition is atomic

Praxis writes into a temporary staging directory first. Only when every overlay, package merge, environment contribution, and patch succeeds does it publish the destination project.

If anything fails—such as a missing patch anchor or an undeclared file conflict—the staging directory is discarded. The requested destination is not left as a half-generated project.

### 7. The result is independent, and it knows its own architecture

The generated repository is a normal standalone project. Praxis is not a runtime dependency. After composition, Praxis installs dependencies and runs `git init` unless `--no-install` or `--no-git` is given (or the folder is already inside a Git repository); these are post-generation steps and do not fetch template code from Git. If one of them fails, the project is kept and the CLI prints the command to finish.

Keeping the effective `praxis.config.json` in the generated repository makes the result inspectable and reproducible: it records which user choices and resolved capabilities produced the project.

A project with a frontend also carries SEO and AI-search basics made from its name and a description: page title and meta description, canonical URL, Open Graph and Twitter card tags, `robots.txt`, `sitemap.xml`, `llms.txt` and schema.org JSON-LD. The public site address is one setting in the frontend's `.env`.

The project also gets `praxis.architecture.json`, the machine-readable description of its layers, rules and commands, and the files written from it: `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes, a decision record and the stack's enforcement config. Inside the project, `praxiflow add resource` writes new features the Praxis way, `praxiflow verify` checks a change, `praxiflow sync` keeps the agent files current, `doctor`, `diff` and `client` keep working after day one, and `praxiflow upgrade` moves the project onto a newer Praxis's foundation without touching the files you changed. See [Agent foundation](docs/agent-foundation.md).
