# Praxis terminology

| Term | Precise meaning |
| --- | --- |
| **Praxis** | The product: the architecture foundation for agentic development. The npm package and the command are `praxiflow`. |
| **Workspace** | One package in this repository: `cli/` or `web/`. |
| **Project** | The output repository requested by a user. |
| **Shape** | `fullstack`, `backend` or `frontend` (`--type`); `shape` in `praxis.config.json`. |
| **Architecture** | `server` or `serverless` (`--architecture`), the first backend question. |
| **Stack** | A server backend: `express` (TypeScript), `django` (Python + DRF) or `gin` (Go) (`--stack`). |
| **Platform** | A serverless backend: `convex` or `supabase` (`--platform`). |
| **Configuration** | A validated configuration object and the `praxis.config.json` written to an output. Praxis writes schema version 4 and reads versions 1 to 3, normalising them to 4. |
| **Module** | A unit the resolver selects, recorded by its 2.0 ID (`server.express`, `capability.redis-cache`, `infra.compose`, `foundation.core`, ...). Its template folder under `cli/templates/` holds a `manifest.json`; some folders keep a 1.x name for now (`pro.capability.<id>` serves `capability.<id>`, `auth.self-hosted` serves `auth.jwt`, `cache.redis` serves Express's redis-cache). |
| **Manifest** | The declarative description of a module's overlays, packages, environment keys, and patches. |
| **Overlay** | A directory tree copied into an output scope when its selectors match. |
| **Selector** | Optional conditions such as `language`, `framework`, `architecture`, `stack`, `platform`, `capability`, `cloud` or `packageManager`. All specified conditions must match. The 1.x selectors `projectType`, `cache`, `database` and `proStack` are still read (`proStack` as an alias of `stack`). |
| **Scope** | Where a contribution is applied: `root`, `frontend`, or `backend`. |
| **Patch** | An exact, single string replacement applied after overlays. A missing or ambiguous target fails generation. |
| **Anchor** | A named comment (`// @praxis:routes`, `# @praxis:settings`) where modules and generators insert code. The same names exist on every server stack. |
| **Token** | A placeholder such as `{{projectName}}` or `{{praxisVersion}}` replaced while files are copied or patched. |
| **Capability** | A selectable operational concern such as `jwt-auth`, `redis-cache`, `background-jobs`, `kubernetes` or `terraform`. There are 29; each is available on every server stack, and on a serverless platform when it applies there. |
| **Requested capabilities** | The capabilities the user selected (`backend.capabilities.requested`). |
| **Resolved capabilities** | Requested capabilities plus their implications, in canonical order (`backend.capabilities.resolved`), recomputed on every load. |
| **Production baseline** | What every backend gets without asking: typed config with production guards, structured logs, request IDs, the error envelope, health probes, limits, idempotency, locks, migrations, the container or platform deploy, the CI, and the agent files. |
| **Layout contract** | The layers, dependency rules, anchors and shared conventions every server stack follows (see [Backend layout contract](layout-contract.md)). |
| **Architecture record** | `praxis.architecture.json`: the machine-readable description of the project's layers, rules, contracts, anchors, features, capabilities, commands and generators. The agent files and the enforcement config are written from it. |
| **Agent files** | `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes and the decision records. `praxiflow sync` keeps them current. |
| **Generator** | A `praxiflow add` subcommand that writes feature code the Praxis way: `resource`, `endpoint`, `job`, `migration`, and on serverless `function`, `internal` (Convex) and `rpc` (Supabase). |
| **UI style**, **landing-page template** | A whole scroll-driven landing page, a `ui.<style>` module (`praxiflow options` lists them). Each ships for Next.js, Vite, Vue and Astro (TypeScript and JavaScript) and Angular (TypeScript). |
| **Starter mode** | Framework-native Tailwind/shadcn scaffolding without a styled landing page; it ships the starter's `DESIGN.md` and `theme.css`. |
| **Template mode** | A selected `ui.<style>` module that replaces the starter page and copies its design system (`DESIGN.md`, `theme.css`), pictures and self-hosted fonts. |
| **Generated project** | A standalone output. It contains no runtime dependency on Praxis. |

## "Template" is overloaded

In ordinary conversation, "template" may mean the complete generated application. In the codebase, template modules are smaller composable units. A full-stack output can combine a workspace module, a frontend module, a styling module, a UI module, a server stack, the database, an auth module, several capability modules, the infrastructure modules, `foundation.core` and several deployment modules.

The authoritative list selected for a configuration comes from the resolver ([`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)), not from the number of directories under `cli/templates/`.

## Retired names

Praxis 1.x had two product names for one CLI and a separate production-backend project type. Praxis 2.0 is one product; production readiness is the default for every backend. [Migration from 1.x](migration-from-1x.md) maps every 1.x name, flag and configuration field to its 2.0 equivalent.
