# Publishing the Praxis documentation to GitHub Wiki

Markdown under `docs/` is the source of truth. GitHub Wiki is a generated read surface, not a second authoring location.

## Automatic publication

On a successful push to `main` that changes managed documentation or Wiki tooling, `.github/workflows/wiki.yml`:

1. checks out the repository;
2. runs `npm run docs:check`;
3. clones `https://github.com/sidhxntt/Praxis.wiki.git`;
4. renders managed pages into the Wiki checkout;
5. commits and pushes only when content changed.

The repository Wiki must be enabled and initialized with one page before its Git repository exists. The workflow uses the repository-scoped `GITHUB_TOKEN`; repository settings must allow Actions write access.

## Local validation

```bash
npm run docs:check

wiki_dir="$(mktemp -d)"
npm run docs:wiki -- "$wiki_dir"
find "$wiki_dir" -maxdepth 1 -type f -print | sort
```

Inspect at least `Home.md`, `_Sidebar.md`, `Code-Architecture.md`, and `Generated-Backends.md` before publishing a structural change.

## Managed page map

| Source | Wiki page |
| --- | --- |
| `docs/index.md` | `Home` |
| `docs/overview.md` | `Overview` |
| `docs/core-internals.md` | `Core-Internals` |
| `docs/template-architecture.md` | `Template-Architecture` |
| `docs/architecture.md` | `Architecture` |
| `docs/terminology.md` | `Terminology` |
| `docs/repository-map.md` | `Repository-Map` |
| `docs/code-architecture.md` | `Code-Architecture` |
| `docs/generation-pipeline.md` | `Generation-Pipeline` |
| `docs/manifest-system.md` | `Manifest-System` |
| `docs/layout-contract.md` | `Layout-Contract` |
| `docs/agent-foundation.md` | `Agent-Foundation` |
| `docs/design-kit.md` | `Design-Kit` |
| `docs/project-shapes.md` | `Project-Shapes` |
| `docs/server-backends.md` | `Server-Backends` |
| `docs/migration-from-1x.md` | `Migration-From-1x` |
| `docs/standard-projects.md` | `Standard-Projects` (a "moved" stub for the retired 1.x page) |
| `docs/praxis-pro.md` | `Praxis-Pro` (a "moved" stub for the retired 1.x page) |
| `docs/standard-frontend-architecture.md` | `Standard-Frontend-Architecture` |
| `docs/express-architecture.md` | `Express-Architecture` |
| `docs/fullstack-architecture.md` | `Fullstack-Architecture` |
| `docs/django-architecture.md` | `Django-Architecture` |
| `docs/gin-architecture.md` | `Gin-Architecture` |
| `docs/capability-architecture.md` | `Capability-Architecture` |
| `docs/compose-architecture.md` | `Compose-Architecture` |
| `docs/kubernetes-architecture.md` | `Kubernetes-Architecture` |
| `docs/terraform-architecture.md` | `Terraform-Architecture` |
| `docs/serverless-architecture.md` | `Serverless-Architecture` |
| `docs/extending-generated-projects.md` | `Extending-Generated-Projects` |
| `docs/using-with-agents.md` | `Using-With-Agents` |
| `docs/cli-commands.md` | `CLI-Commands` |
| `docs/guardrails.md` | `Guardrails` |
| `docs/limits-and-disclaimers.md` | `Limits-And-Disclaimers` |
| `docs/licence.md` | `Licence` |
| `docs/generated-backends.md` | `Generated-Backends` |
| `docs/ui-templates.md` | `UI-Templates` |
| `docs/hero-porting.md` | `Hero-Porting` |
| `docs/testing.md` | `Testing` |
| `docs/agent-evaluation.md` | `Agent-Evaluation` |
| `docs/agent-guide.md` | `Agent-Guide` |
| `docs/template-agent-guide.md` | `Template-Agent-Guide` |
| `docs/wiki-publishing.md` | `Wiki-Publishing` |
| `docs/edge-case-status.md` | `Edge-Case-Status` |

The list lives in `pages` in [`scripts/render-github-wiki.mjs`](../scripts/render-github-wiki.mjs). The renderer also manages `_Sidebar.md` and `_Footer.md`. It does not delete other Wiki files; obsolete unmanaged pages must be reviewed and removed deliberately. Retired pages stay managed as short "moved" stubs, so links to them keep working. `docs/release-notes-2.0.0.md` is not published to the Wiki.

## Maintenance rules

- Change source Markdown, never only the Wiki copy.
- Keep source links repository-relative so they work on GitHub and can be validated locally.
- Mark future direction explicitly and never mix it into current architecture diagrams.
- Do not include credentials, private deployment data, or raw incident logs.
- Update the page map, sidebar, renderer, the file list in `.github/workflows/wiki.yml`, and link tests together when adding a page.

