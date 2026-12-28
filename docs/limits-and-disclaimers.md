# Limits and disclaimers

What Praxis does not do, the known gaps, what is not available and what stays your responsibility. The same text is on the [documentation site](https://praxissflow.netlify.app/docs/help/limits); the capability list is in [Capabilities](capability-architecture.md).

## What Praxis does not do

- **It does not write your product.** It cannot know what your app does, so it writes none of your product's APIs, data model or business rules. A new backend has health checks, sign-in routes if you choose sign-in, and the structure your features go into.
- **It does not host or run anything.** You deploy, and you pay your providers.
- **It does not create accounts or keys.** Clerk, Supabase, Convex, Sentry, cloud and email accounts are yours to set up.
- **It is not needed at run time.** The project is ordinary code that you own.

## Security

- On Express, Django and Gin, the routes `add resource` writes are **public** until you protect them.
- `.env.example` values are placeholders. Set your own secrets and never commit them.
- `verify` checks that the project follows its architecture and that its own tests pass. It does not prove your business logic is correct or secure. Review code before you ship it, including code your agent wrote.
- Review the generated Kubernetes and Terraform before you apply them. They create real resources that cost money, and they have not been run against your account.

## Known gaps

- The readiness check does not cover object storage on Django and Gin, or the queue, search and Kafka on Django.
- The CI generated for Convex and Supabase does not run `praxiflow verify`. Run it yourself.
- On Google Cloud, Terraform keeps 7 days of point-in-time recovery, not the 35 days its README states.
- The generated Kubernetes files have no Ingress or load balancer, and only the API has a network policy.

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
- Docker for local databases and the full `verify` run.
- npm, pnpm, Yarn 1 or Bun.

## Upgrading

- Praxis 1.x server projects are not restructured in place. `praxiflow upgrade` lists what to move.
- `upgrade` never overwrites a file you edited.

## Licence and warranty

Praxis is free and MIT licensed, provided as is, without warranty. The code it generates is yours. Outside services and libraries have their own terms.

## Coding agents

Agents make mistakes. Ask yours to run `praxiflow verify`, read what it changed, and keep your work in Git so you can undo it.
