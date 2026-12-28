# Configuration

`praxis.config.json` records the choices a project was created from. You can also write one by hand and create a project from it, or share part of one with a team as a preset. This page is the reference for schema version 4, and for the environment variables the CLI reads.

## Using a configuration file

```bash
npx praxiflow --config shop.json                                # create ./<name>
npx praxiflow shop-2 --config shop.json                         # the same choices, another name
npx praxiflow --config my-app/praxis.config.json --out my-app-2  # regenerate a project
npx praxiflow --config shop.json --dry-run                      # show the plan only
```

A positional name and [answer flags](cli-commands.md#creating-a-project) override what the file says. The destination must not exist. Praxis does not create a project inside a folder that has a `praxis.config.json`, so give your own file another name (`shop.json`) or pass `--out`.

Inside a generated project, `doctor`, `diff`, `add` and `upgrade` read `praxis.config.json`. Editing it does not change the code: use [`praxiflow add`](extending-generated-projects.md#praxiflow-add), or regenerate into a new folder with `--out`.

The file is plain JSON, without comments. An unknown key is an error. For editor completion, point `$schema` at the published schema, or print it:

```bash
npx praxiflow schema > praxis.config.schema.json
```

## An example

```json
{
  "schemaVersion": 4,
  "name": "shop",
  "shape": "fullstack",
  "backend": {
    "architecture": "server",
    "stack": "express",
    "auth": { "provider": "jwt" },
    "capabilities": { "requested": ["background-jobs", "sentry"] },
    "deployment": ["docker"]
  },
  "frontend": {
    "framework": "next",
    "deployment": ["docker"]
  },
  "packageManager": "npm"
}
```

A serverless backend looks like this:

```json
{
  "schemaVersion": 4,
  "name": "notes",
  "shape": "backend",
  "backend": {
    "architecture": "serverless",
    "platform": "supabase",
    "auth": { "provider": "platform" }
  },
  "packageManager": "npm"
}
```

## Top-level fields

| Field | Values | Notes |
| --- | --- | --- |
| `schemaVersion` | `4` | A file with `shape` may leave it out. |
| `name` | text | Required, unless given on the command line. See [project names](#project-names). |
| `shape` | `fullstack`, `backend`, `frontend` | Required. |
| `backend` | object | Required for `fullstack` and `backend`; not allowed for `frontend`. |
| `frontend` | object | Required for `fullstack` and `frontend`; not allowed for `backend`. |
| `packageManager` | `npm`, `pnpm`, `yarn`, `bun` | Required with a frontend, an Express backend or a serverless backend; not allowed for a Django or Gin backend on its own. `yarn` means Yarn 1. |
| `packageManagerVersion` | an exact release, such as `11.6.2` | Optional, only with `packageManager`. Without it Praxis pins the installed release, else its own default. |
| `extends` | a path or a list of paths | [Team presets](#presets-and-extends). |
| `$schema` | URL | For editors. |
| `praxisVersion` | version | Written by Praxis: the version that wrote the record. |
| `modules` | list of module IDs | Written by Praxis. It resolves them again when it reads the file and says if they differ. |
| `fingerprints` | `sha256:<hex>` | Written by Praxis: the digest of `praxis.fingerprints.json`. |

`installDependencies` and `initializeGit`, saved by earlier versions, are ignored: use `--no-install` and `--no-git`.

## `backend` on a server

| Field | Values | Default |
| --- | --- | --- |
| `architecture` | `server` | required |
| `stack` | `express` (TypeScript), `django` (Python, Django REST Framework), `gin` (Go) | required |
| `database` | `postgres` | `postgres` |
| `auth.provider` | `none`, `jwt`, `clerk`, `supabase` | required. `clerk` and `supabase` work with Express only. |
| `auth.social` | `true`, `false` | `false`. With `jwt` or `none`; Clerk and Supabase Auth already include social sign-in. |
| `auth.fineGrained` | `true`, `false` | `false`. Needs `jwt`. |
| `capabilities.requested` | [capability names](#capabilities) | `[]` |
| `capabilities.resolved` | capability names | Computed. Leave it out; if present it must match. |
| `infrastructure.kubernetes` | `true`, `false` | `false` |
| `infrastructure.terraform` | `aws`, `azure`, `gcp`, `null` | `null` |
| `deployment` | `docker`, `railway`, `render` | `[]`, no deployment files. `railway` beside a Django or Gin backend needs a frontend. |

Every server backend has Docker Compose. See [Server backends](server-backends.md).

## `backend` on a serverless platform

| Field | Values | Default |
| --- | --- | --- |
| `architecture` | `serverless` | required |
| `platform` | `convex`, `supabase` | required |
| `auth.provider` | `platform` (Convex Auth or Supabase Auth), `clerk` | required |
| `auth.social` | `true`, `false` | `false`. With `platform` only. |
| `auth.fineGrained` | `true`, `false` | `false`. Not with Clerk on Supabase. |
| `capabilities.requested` | [capability names](#capabilities) | `[]` |
| `capabilities.resolved` | capability names | Computed, as above. |
| `environments` | `dev`, `prod`, `preview` | `["dev", "prod"]`. Both `dev` and `prod` are required. |

Clerk needs a Next.js or Vite frontend, or no frontend. With Clerk on Supabase, `search`, `realtime` and `object-storage` are refused too. See [Serverless architecture](serverless-architecture.md).

## `frontend`

| Field | Values | Default |
| --- | --- | --- |
| `framework` | `next`, `vite` (React), `vue`, `astro`, `angular` | required |
| `language` | `typescript`, `javascript` | `typescript`. Angular is TypeScript only. |
| `styling` | `tailwind-shadcn` | `tailwind-shadcn` |
| `ui` | `{ "mode": "starter" }` or `{ "mode": "template", "style": "<id>" }` | starter |
| `deployment` | `vercel`, `netlify`, `docker` | `[]`, no deployment files. A Docker image is not available beside a serverless backend. |

See [Frontend architecture](standard-frontend-architecture.md).

## Landing page templates

The `starter` is a plain Tailwind and shadcn/ui page. Each template below is a whole landing page that plays as the visitor scrolls, and ships for all five frameworks. Use the ID with `--ui <id>` or `frontend.ui.style`.

| ID | Name | Theme | A page for |
| --- | --- | --- | --- |
| `duck` | Fly Duck | dark | a creative studio with a sense of humour |
| `futura` | Futura | light | a forecasting product |
| `j33` | J33 | light | a design studio |
| `jovi` | Jovi Bot | light | an AI support product |
| `omni` | Omni Vision | light | an image-recognition product |
| `oqo` | OQO | light | a precision-medicine company |
| `scan` | Gem Scan Pro | light | a hand-held hardware product |
| `sphere` | Smart/Sphere | light | a private club and forum |
| `turbo` | Verde S | light | a sports car launch |
| `void` | Void Security | dark | a computer-security product |

To look at them, run `npx praxiflow` and open the gallery at the template question. A template's film is downloaded after the install; without a network the page shows stills. See [UI templates](ui-templates.md). To add one to an existing project: `npx praxiflow add ui.<id>`.

## Capabilities

List these in `capabilities.requested`, or pass them to `--capabilities`:

`redis-cache`, `background-jobs`, `scheduled-jobs`, `email-tasks`, `object-storage`, `search`, `realtime`, `kafka`, `feature-flags`, `seed-data`, `sentry`, `prometheus`, `opentelemetry`, `elk`, `synthetic-monitoring`, `load-testing`, `compliance-audit`, `nginx`, `autoscaling`, `high-availability`, `edge-protection`, `database-resilience`, `disaster-recovery`, `cloud-secrets`

Five more are chosen through other fields, and listing them in `requested` is an error: `jwt-auth` (`auth.provider`), `social-auth` (`auth.social`), `fine-grained-auth` (`auth.fineGrained`), `kubernetes` and `terraform` (`infrastructure`). On a server backend the `--capabilities` flag does accept them.

Some capabilities bring others, which appear in `resolved`. For example, `email-tasks` adds `background-jobs`, which adds `redis-cache`. `autoscaling`, `high-availability` and `cloud-secrets` add `kubernetes`. `edge-protection`, `database-resilience` and `disaster-recovery` add `terraform`, so `infrastructure.terraform` must name a cloud.

A serverless platform refuses the capabilities it manages itself. `npx praxiflow options` describes each capability, and `npx praxiflow options --json` gives each refusal with its reason. The full matrix is in [Capabilities](capability-architecture.md).

## Project names

The name becomes the folder, and more depending on your choices:

| When the project has | The name must |
| --- | --- |
| anything | use letters, digits, `.`, `-`, `_`; start with a letter or digit |
| a frontend, Express or serverless backend | be lowercase |
| a Django or Gin backend | be lowercase, without dots (Django: also end with a letter or digit) |
| Kubernetes or Terraform | use only lowercase letters, digits and `-`; start with a letter, end with a letter or digit, at most 40 characters |

A name such as `my-app` satisfies every rule. An error suggests a name that does.

## Presets and `extends`

A file may name one or more base files in `extends`. The bases are read first and the file is laid over them: objects merge key by key, and any other value, lists included, is replaced. Paths are relative to the file that names them, and a base may extend another.

A team file, `team.praxis.json`:

```json
{
  "shape": "backend",
  "backend": { "architecture": "server", "stack": "gin", "auth": { "provider": "jwt" } }
}
```

One service's file, `orders.praxis.json`:

```json
{ "extends": "team.praxis.json", "name": "orders" }
```

```bash
npx praxiflow --config orders.praxis.json
npx praxiflow billing --config team.praxis.json   # a preset without a name takes it from the command
```

The generated `praxis.config.json` is complete and has no `extends`. The merged result is what is validated, so an editor using the schema may accept a preset that Praxis then refuses.

## Older versions

Files of schema versions 1 to 3 (Praxis 1.x) are still read and converted, with a note for anything that changed. A version above 4 is refused. See [Migration from 1.x](migration-from-1x.md).

## Environment variables

These change how the `praxiflow` command behaves. They are separate from your application's variables, which are in its `.env.example` files.

| Variable | Effect |
| --- | --- |
| `CI` | Any value but `false` or `0`: no questions, no styling, and the gallery is not opened. With `CI=true`, `verify` runs integration tests against `DATABASE_URL`. |
| `PRAXIS_VERIFY_DATABASE_URL` | A PostgreSQL database `verify` may migrate and test against, instead of starting one. The tests write to it. |
| `DATABASE_URL` | Used by `verify` only when `CI=true`. |
| `PRAXIS_CACHE_DIR` | Where downloaded template media is cached. Default: `~/Library/Caches/praxis` on macOS, `%LOCALAPPDATA%\praxis\Cache` on Windows, otherwise `$XDG_CACHE_HOME/praxis` or `~/.cache/praxis`. |
| `PRAXIS_MEDIA_BASE` | A folder or URL holding `<template>/<file>`, used instead of the address the template names (a mirror). A generated project's media script reads it too. |
| `PRAXIS_RUNTIME_LABEL` | A prefix for the local Supabase project `verify` starts. |
| `SOURCE_DATE_EPOCH` | The date, in seconds since 1970, used in decision records and migration names, for reproducible output. |
| `NO_COLOR`, `FORCE_COLOR=0`, `TERM=dumb` | Plain output. `TERM=dumb` also means no questions. |
