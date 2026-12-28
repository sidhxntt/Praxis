# Getting started

This page takes you from an empty folder to a running project with its first feature. It uses the recommended stack: a Next.js frontend and an Express API with PostgreSQL and email and password accounts.

## Before you start

| You need | For |
| --- | --- |
| Node.js 20 or newer | the CLI |
| Node.js 22.12 or newer | the JavaScript projects it writes (Angular needs 22.22.3, Astro 22.23.4) |
| Git | `git init` (or pass `--no-git`) |
| Docker with the Compose plugin | PostgreSQL on your machine, and the full `praxiflow verify` |
| `pdm` or `go` | only for a Django or a Gin backend |

## Install

Run it without installing:

```bash
npx praxiflow
```

Or install it once and call `praxiflow` directly:

```bash
npm install --global praxiflow
praxiflow --version
```

The rest of this page writes `npx praxiflow`; with a global install, drop `npx`.

## Create a project

```bash
npx praxiflow my-app --quick
```

`--quick` asks nothing: full-stack Next.js and Express, TypeScript, PostgreSQL, JWT accounts, npm, no extra capabilities and no deployment files. It installs the dependencies and runs `git init`.

To choose for yourself, run `npx praxiflow` and answer the questions. The builder shows the plan and asks before it writes anything. It starts with more ticked than `--quick` does: a recommended set of capabilities and Docker images.

Other ways to create a project: [answer flags](cli-commands.md#creating-a-project) for a different stack without questions, [`praxiflow propose`](cli-commands.md#praxiflow-propose) to get a configuration from a description, a [configuration file](configuration.md), or [your coding agent](using-with-agents.md). Add `--dry-run` to any of them to see the plan and write nothing.

## What you get

```text
my-app/
├── frontend/                  Next.js app, with DESIGN.md
├── backend/                   Express API: src/, prisma/, openapi/, test/
├── e2e/                       end-to-end script for the running stack
├── docker-compose.yml         PostgreSQL and the whole stack
├── .github/workflows/         CI
├── AGENTS.md, CLAUDE.md       rules for coding agents
├── ARCHITECTURE.md            the layout, explained
├── praxis.architecture.json   the architecture as data, which verify enforces
├── praxis.config.json         your choices (see Configuration)
└── praxis.fingerprints.json   each file as Praxis wrote it
```

It is ordinary code that you own. Commit all of it, the three `praxis.*.json` files included.

## Run it

The CLI prints these steps when it finishes.

```bash
cd my-app
cp frontend/.env.example frontend/.env
cp backend/.env.example backend/.env
```

In `backend/.env`, set two values:

```text
DATABASE_URL=postgresql://app:app@localhost:5432/app
JWT_SIGNING_KEY=<32 or more random characters, for example from: openssl rand -hex 32>
```

Then start PostgreSQL, apply the migrations and run both apps:

```bash
docker compose up -d --wait postgres
cd backend && npm run migrate && cd ..
npm run dev
```

The API listens on http://localhost:4000 and the frontend on http://localhost:3000. Ctrl-C stops them.

## Add your first feature

```bash
npx praxiflow add resource todos --fields "title:string,done:boolean"
cd backend && npm run migrate && cd ..
```

This writes `backend/src/modules/todos/`, the Prisma model and its migration, the OpenAPI entries, the tests, and the routes to list, create, read, update and delete under `/api/v1/todos`. The new routes do not check who is calling: add that before you expose them. `--dry-run` lists the files without writing them.

The [feature generators](agent-foundation.md#feature-generators) differ per backend; `praxiflow add resource --help` lists the field types.

## Verify

```bash
npx praxiflow verify --fast   # static checks and tests
npx praxiflow verify          # and the running stack with Docker Compose
```

Each finding names the file, line, rule and fix. The integration tests need Docker, or a database you name in `PRAXIS_VERIFY_DATABASE_URL`.

## Where to go next

| To | Read |
| --- | --- |
| See where you are and what to run next | run `npx praxiflow` inside the project ([status](cli-commands.md#praxiflow-status)) |
| Add a capability or a deploy target later | [After day one](extending-generated-projects.md#after-day-one-add-doctor-diff-and-client) |
| Build with a coding agent | [Use Praxis with your agent](using-with-agents.md) |
| Change the choices or share them with a team | [Configuration](configuration.md) |
| Fix an error | [Troubleshooting](troubleshooting.md) |
| Look up a command | [CLI commands](cli-commands.md) |
| Compare backends | [Backend comparison](generated-backends.md) |
