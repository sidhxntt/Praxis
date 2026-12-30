# Limits and disclaimers

What Praxis covers, what stays your responsibility, and the disclaimers. The same subject is on the [documentation site](https://praxissflow.netlify.app/docs/help/limits); the capability list is in [Capabilities](capability-architecture.md).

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
- An existing project can be [adopted](cli-commands.md#praxiflow-adopt) only when it is an Express 5 backend in TypeScript with Prisma 7 and PostgreSQL. Its tests show only what they ask about: background work, calls to other services and rare errors need a person's review. When a frontend is adopted with its backend (in the version after 2.7.0), Praxis compares its files, pages, requests and build with the old ones and does not look at the screens; settings of hosts outside the repository are yours to change. Adopting a Supabase project (in the version after 2.7.0) compares its database and the answers your tests ask for; test Realtime subscriptions, scheduled jobs and calls to outside services where they run. Adopting a Convex project (in the version after 2.7.0) tests what its functions answer when they are called; subscriptions, scheduled jobs and calls to other services are for a person to check. A function that `praxiflow add` writes there signs its caller in by the token alone: decide how that agrees with the project's own sign-in before it is released. On Gin (in the version after 2.7.0), adopt works with goose and golang-migrate; projects with another migration tool, or with migrations written in Go, are refused. Adopting a Django project (in the version after 2.7.0) compares what its tests ask over HTTP, its database, URL patterns, declared permissions and settings; server timeouts, background work and calls to other systems are not exercised. On every stack, the list of code to read is made by reading the code: read the pull request as well.
- `praxiflow add` only adds modules. Removing or replacing one, or changing the project type, means generating a new project.
- A frontend-only project has no architecture record, feature generators, `explain` or `sync`. It has agent files, `verify` and `doctor`.
- In a full-stack project the layer rules and generators cover the backend, not the frontend.

## Security

- On Express, Django and Gin, the routes `add resource` writes are **public** until you protect them.
- `.env.example` values are placeholders. Set your own secrets and never commit them.
- `verify` checks that the project follows its architecture and that its own tests pass. It does not prove your business logic is correct or secure. Review code before you ship it, including code your agent wrote.
- CI blocks a merge only if you protect `main` and require the checks.
- The CI of a Convex or Supabase project deploys to production on a push to `main` once its deploy secrets are set.
- Review the generated Kubernetes and Terraform before you apply them. They create real resources that cost money. They are a starting point, checked with standard tools but not run against a cloud account, so read every plan.
- Before you ship, run the full `praxiflow verify` and build the frontend.

## Combinations it refuses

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
