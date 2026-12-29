# Limits and disclaimers

What Praxis does not do, the known gaps, what is not available and what stays your responsibility. The same text is on the [documentation site](https://praxissflow.netlify.app/docs/help/limits); the capability list is in [Capabilities](capability-architecture.md).

## What Praxis does not do

- **It does not write your product.** It cannot know what your app does, so it writes none of your product's APIs, data model or business rules. A new backend has health checks, sign-in routes if you choose sign-in, and the structure your features go into.
- **It does not host or run anything.** You deploy, and you pay your providers.
- **It does not create accounts or keys.** Clerk, Supabase, Convex, Sentry, cloud and email accounts are yours to set up.
- **It is not needed at run time.** The project is ordinary code that you own.
- **It does not control your coding agent.** It installs no hooks and blocks no commands. Its checks catch mistakes when they are run. See [Guardrails for coding agents](guardrails.md).

## What it generates, and no more

- Web frontends and web backends only: no mobile or desktop apps.
- No payments or billing.
- The templates are landing pages, not dashboards or admin panels.
- Sites ship SEO and AI-search basics only ([Frontend architecture](standard-frontend-architecture.md#seo-and-ai-search)): no ranking or citation is promised, nothing is submitted to a search engine, and the content, further pages and their sitemap entries are yours.
- CI is GitHub Actions only.
- An existing project can be [adopted](cli-commands.md#praxiflow-adopt) (unreleased) only when it is an Express 5 backend in TypeScript with Prisma 7 and PostgreSQL. Its tests show only what they ask about: background work, calls to other services and rare errors need a person's review.
- `praxiflow add` only adds modules. Removing or replacing one, or changing the project type, means generating a new project.
- A frontend-only project has no architecture record, feature generators, `explain` or `sync`. It has agent files, `verify` and `doctor`.
- In a full-stack project the layer rules and generators cover the backend, not the frontend.

## Security

- On Express, Django and Gin, the routes `add resource` writes are **public** until you protect them.
- `.env.example` values are placeholders. Set your own secrets and never commit them.
- `verify` checks that the project follows its architecture and that its own tests pass. It does not prove your business logic is correct or secure. Review code before you ship it, including code your agent wrote.
- CI blocks a merge only if you protect `main` and require the checks.
- The CI of a Convex or Supabase project deploys to production on a push to `main` once its deploy secrets are set.
- Review the generated Kubernetes and Terraform before you apply them. They create real resources that cost money, and they have not been run against your account.

## Known gaps

- `verify --fast` does not build the frontend; run its build before you ship. In a full-stack project with Express, Django or Gin, the secret scan runs only when the backend changes.
- The readiness check does not cover object storage on Django and Gin, or the queue, search and Kafka on Django.
- The CI generated for Convex, Supabase and frontend-only projects does not run `praxiflow verify`. Run it yourself.
- The frontend-only CI has no secret scan.
- The `doctor` and `verify` CI steps pass with a notice while the Praxis version that wrote the project is not on npm.
- Terraform has never been applied to a real cloud account. Reading it found parts that will likely stop a first apply: on Azure, the container registry, Redis and storage are closed to the network with no private endpoint, and the cluster has no Microsoft Entra sign-in although local accounts are off; on Google Cloud, Cloud SQL and Redis lack private services access and the private nodes have no Cloud NAT; with the search capability, Terraform needs a running cluster at plan time.
- On Google Cloud, Terraform keeps 7 days of point-in-time recovery, not the 35 days its README states.
- Without Terraform, the generated Kubernetes files have no Ingress or load balancer. With Terraform, the API stays private until you turn [edge protection](terraform-architecture.md#edge-protection) on. Only the API has a network policy.

## Not available

These stop before anything is written, with the reason:

- Clerk and Supabase Auth on Django and Gin.
- A Docker image of the frontend beside a Convex or Supabase backend.
- Railway for a Django or Gin backend on its own, and Railway or Render beside a serverless backend.
- Clerk on Convex or Supabase with a Vue, Astro or Angular frontend.
- Clerk on Supabase with search, realtime, object storage or fine-grained permissions.
- Social sign-in beside Clerk (Clerk has its own).
- Server capabilities that Convex and Supabase manage themselves. See [Capabilities](capability-architecture.md).
- JavaScript backends, MongoDB and Memcached. Server backends are TypeScript, Python or Go, with PostgreSQL. Angular is TypeScript only.

## Requirements

- Node.js 20 or newer for the CLI. Generated JavaScript projects need Node.js 22.12 or newer.
- Python with PDM for Django, Go for Gin.
- Docker for local databases, integration tests and the full `verify` run. A missing tool exits 3 and writes nothing.
- The interactive builder needs a terminal. Without one, pass answer flags, `--quick` or `--config`.
- npm, pnpm, Yarn 1 or Bun.

## Upgrading

- Praxis 1.x server projects are not restructured in place. `praxiflow upgrade` lists what to move.
- `upgrade` never overwrites a file you edited.

## Licence and warranty

From version 2.2.1 Praxis is licensed under PolyForm Shield 1.0.0: any use is allowed except providing a product that competes with Praxis. Versions up to and including 2.0.0 stay MIT for anyone who has them. The projects you generate are yours. The landing-page templates may not be resold or shared as templates, or added to another template library or generator. Praxis is provided as is, without warranty. See [Licence](licence.md).

## Coding agents

Agents make mistakes. Ask yours to run `praxiflow verify`, read what it changed, and keep your work in Git so you can undo it.
