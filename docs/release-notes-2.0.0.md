# Release notes: praxiflow 2.0.0 (draft)

> **Draft for the owner.** Not published, not tagged. Review it with the checklist at the end, adjust the wording, then use it as the body of the `cli-v2.0.0` and `v2.0.0` GitHub Releases ([`RELEASING.md`](../RELEASING.md)). The complete list of changes is the 2.0.0 section of [`cli/CHANGELOG.md`](../cli/CHANGELOG.md).

## Praxis 2.0: the architecture foundation for agentic development

Coding agents are fast, but they choose a different architecture on every prompt and skip the operational work production needs. Praxis 2.0 gives a project, and the people and agents working on it, one deliberate, documented, production-ready architecture, and keeps it enforced after day one.

Praxis 1.x was two products in one CLI: Praxis Flow for frontends, Express and full-stack projects, and Praxis Pro for the Django and Go production backends. 2.0 is **one product, Praxis**. The npm package and the command stay `praxiflow`, and it is still free and MIT-licensed.

```bash
npx praxiflow@2.0.0
```

## Breaking changes

Read these before upgrading. Each one is described in full, with the old and new names, in the [migration guide](migration-from-1x.md).

- **One product.** There is no separate production-backend project type. `--type pro` still works, with a deprecation notice, and means `--type backend --architecture server --stack django|gin`; the builder's "Production Backend" path is gone.
- **`praxis.config.json` is schema version 4.** Versions 1 to 3 are still read and normalised; writing always produces version 4.
- **Removed: MongoDB, Memcached and JavaScript server backends.** PostgreSQL is the only server database (Convex is the document-style option) and caching is the `redis-cache` capability. A 1.x configuration with MongoDB, Memcached or a JavaScript Express backend is generated with PostgreSQL, Redis or TypeScript, each with a notice; the flags `--database mongo` and `--cache memcached` are refused (exit code 2) with the replacement. A JavaScript frontend stays JavaScript.
- **Every server backend has a new layout**, the [backend layout contract](layout-contract.md): routes under `/api/v1`, health at `/api/v1/health/{live,ready,startup}`, one error envelope `{"error": {"status", "code", "message", "details"?, "requestId"}}`, migrations as their own step, and shared environment variable names (`JWT_SIGNING_KEY`, `REDIS_URL`, `DATABASE_URL`, `CORS_ORIGIN`, `PORT`). 1.x projects are not restructured in place.
- **The JWT token format changed.** Express JWT auth issues 15-minute access tokens (`JWT_TTL_SECONDS=900`) and single-use refresh tokens (`JWT_REFRESH_TTL_SECONDS`, 7 days) with rotation and revocation, and register and login return `{ user, token, refresh }`. Every token now carries a `jti` and a `token_type`, so a refresh token is never accepted as an access token. Tokens issued before this format, by a 1.x project or by an Express project generated from a pre-release 2.0 build during the 2.0 work, are refused: users sign in again once the project takes the new auth module.
- **A full-stack frontend build needs the backend's public URL.** `npm run build` stops with the variable's name when `NEXT_PUBLIC_API_URL`, `VITE_API_URL`, `PUBLIC_API_URL` or `*_CONVEX_URL` (on Supabase, the URL and the publishable key) is not set, instead of falling back to `http://localhost:4000`. Copy `frontend/.env.example` to `frontend/.env` for local builds, and set the values on Vercel, Netlify or in the Docker build.
- **Exit codes follow one table** (0 success, 1 problems found, 2 usage error, 3 a missing tool, 4 a composition error, 5 a failed step after generation, 130 interrupted). Each of these exited 1 in 1.x: a missing tool is now 3; a composition conflict, a missing anchor, an `add` conflict and an existing destination folder are 4; a failed install or `git init` after create or `add` is 5; an invalid configuration file and a project command run outside a project are 2. Every configuration Praxis refuses exits 2; with `--json` a compatibility refusal has the code `invalid_config` (a value outside the list `invalid_value`, a module Praxis does not compose `not_available`).
- **Clerk is Clerk Core 3.** Next.js frontends pin `@clerk/nextjs` 7.15.3 (1.x had Core 2), with a `proxy.ts` running `clerkMiddleware()` and `<Show when="signed-in">` replacing `<SignedIn>` and `<SignedOut>`, which Core 3 removes. Vite frontends use `@clerk/react` 6.22.4, which replaces the deprecated `@clerk/clerk-react`, beside Express, Supabase and Convex.
- **`--json` failures of `add`, `doctor`, `diff` and `upgrade`** are one JSON document on stdout, a usage mistake included (they were a line on stderr). `add --json` gains `ok` and `nextSteps`, `diff --json` gains `ok` and `changed`.
- **Removed template folders:** `backend.express`, `database.mongo`, `cache.memcached`, `pro.core`, `pro.django`, `pro.gin`, `pro.compose`, `pro.kubernetes` and `pro.terraform.*`. Their IDs stay readable as aliases, so `doctor`, `diff` and `add` keep working on 1.x projects.

## What's new

**Architecture is the first question.** Choose **server** (TypeScript + Express, Python + Django/DRF or Go + Gin, each with PostgreSQL) or **serverless** (Convex or Supabase), then the frontend if you want one (Next.js, Vite React, Vue, Astro or Angular). Every frontend pairs with every backend in a full-stack project. Every question has a flag: `--architecture`, `--stack`, `--platform`, `--auth`, `--auth-options`, `--capabilities`, `--infrastructure`, `--cloud`, `--environments`.

**Every backend is production-ready.** There is no thin variant and no separate tier. Each server stack follows the same layout contract (composition root, config, platform, http, modules, jobs, db) in its own idiom and ships typed config with production guards, JSON logs with request IDs, one error envelope, health probes, security headers, rate limits, a PostgreSQL-backed `Idempotency-Key`, advisory locks, graceful shutdown, migrations as their own step, a non-root image installed from the lockfile and a CI with pinned actions and security scans. Convex and Supabase keep the same conventions in their own layouts, with rate limits and idempotency enforced in the database.

**All 29 capabilities on every server stack.** Express gains every capability Django and Gin had (background and scheduled jobs, email, object storage, search, realtime, Kafka, feature flags, seed data, Sentry, Prometheus, OpenTelemetry, ELK, compliance audit, nginx, load testing, synthetic monitoring, Kubernetes, Terraform and the reliability set). Convex and Supabase offer the ones that apply and refuse the rest with a reason. Each capability has a behavioural spec that runs against real services.

**Django on par with Express and Gin.** Django reads the same settings (`JWT_TTL_SECONDS` and `JWT_REFRESH_TTL_SECONDS` with JWT auth, `HTTP_HEADERS_TIMEOUT_MS`, `REDIS_CONNECT_TIMEOUT_MS` with redis-cache) and, on SIGTERM, reports itself not ready at once, before it drains, so a load balancer stops sending it traffic first. Every container image in the templates is pinned to an exact release, and a test fails on a floating tag.

**Full-stack across languages.** A server full-stack project puts the backend in `backend/` beside `frontend/`, commits the frontend's typed client (checked for staleness in CI), runs the frontend in Compose beside the API and ships an end-to-end script (`npm run e2e`). Django and Gin deploy with Docker, Render, and Railway beside a frontend.

**A foundation agents can read, extend and check.**

- `praxis.architecture.json` describes the project's layers, rules, contracts, anchors, features, capabilities, commands and generators. `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes, decision records and the stack's enforcement config are written from it.
- `praxiflow add resource|endpoint|job|migration` (and `function` and `internal` on Convex, `function` and `rpc` on Supabase) write feature code the Praxis way, deterministic and never overwriting.
- `praxiflow verify` runs the static checks, the tests and the runtime probes and reports every finding with its file, line, rule and fix.
- dependency-cruiser, import-linter, go-arch-lint, ESLint rules or SQL and RLS checks, plus `praxiflow doctor --architecture`, fail CI on a layering violation.
- `praxiflow sync`, `explain` and `status` keep the agent files current and say where code belongs.
- `praxiflow upgrade` moves a project onto a newer Praxis's foundation, applying only fingerprint-exact changes and listing the rest for you.
- Every one of these is an MCP tool (`praxiflow mcp`, 21 tools, checked by a parity test), and the Claude Code plugin's skill uses them.

**A design and agent kit in every frontend project.** Every project with a frontend, alone or beside any backend, gets skills Claude Code loads from `.claude/skills/`: `web-design` (a full process for UI work with references, rendered starter kits and scripts that render a page at every width and scan it), `app-design`, `brand`, `swarm`, `ui-sound`, and the MIT `threejs` and `web-motion` skills. It also gets guides for working with coding agents in `docs/agents/` (briefing, context, commands, writing skills, swarms, autopilot, spending less, security, payments) and a brand card in `DESIGN.md`, with pointers in `AGENTS.md` and `CLAUDE.md`. See [Design and agent kit](design-kit.md).

**`praxiflow view`.** A read-only dashboard on `127.0.0.1` with a session token: the architecture map with `doctor --architecture` findings, the project's health with a button that runs `verify --fast`, and the API routes with the environment variable names each module needs. It never shows a value from `.env` and writes nothing.

**A better CLI.** At a terminal, a gradient Praxis banner, a step rail above each builder question and a finish card with the next commands; plain text for pipes, CI, `NO_COLOR`, `--json` and MCP. A builder with back navigation, a plan screen that shows the folder tree and why each module was added, and every choice the validator would refuse shown disabled with the reason; documented exit codes, with every configuration refusal a usage error (2); a JSON Schema of `praxis.config.json` that refuses what the CLI refuses (the two rules it cannot express are named in its `$comment`); a JSON Schema for every command's `--json` output (`praxiflow schema --output <command>`); help with examples on every command; and shell completion (`praxiflow completion bash|zsh|fish`).

**The website's questionnaire** asks the builder's 2.0 questions and writes a `praxiflow` command with the 2.0 flags only, disabling with the reason what the CLI refuses; it reads `praxiflow options --json` as is.

## Upgrading from 1.x

1.x configurations and flags keep working. 1.x projects are not restructured in place: they keep working with `praxiflow doctor`, `diff` and `add`, and `doctor` warns once on a 1.x Express or Gin layout. To move one to the 2.0 layout, run `praxiflow upgrade` inside it: on a 1.x server layout (Express `src/lib/`, Gin `internal/httpserver/`, Django helpers at the top of `core/`) it explains the layout change and lists each of your files with where it goes. With `--out` it then generates a 2.0 project from the same, normalised configuration into a new folder, without installing or running `git init`, and changes nothing in the old one:

```bash
cd my-1x-app
npx praxiflow@2.0.0 upgrade --dry-run --out ../my-app-2   # the plan; writes nothing
npx praxiflow@2.0.0 upgrade --out ../my-app-2
```

Then move your code across, using `praxiflow add resource` for each feature and `praxiflow verify` to check. `praxiflow --config praxis.config.json --out ../my-app-2` also writes a 2.0 project from the same configuration, and installs and runs `git init`, but lists no moves. The [migration guide](migration-from-1x.md) lists what normalises automatically, every rename and the steps.

## Known limitations in 2.0.0

**Not available yet.** These stop before anything is written, with exit code 2, the `--json` error code `not_available` and the reason, and `praxiflow options` lists them under `constraints.notAvailableYet`:

- Clerk and Supabase Auth on Django and Gin (choose `--auth jwt` or `--auth none`, or Express);
- a Docker image of the frontend beside Convex or Supabase (deploy the frontend with Vercel or Netlify; the platform hosts the backend).

**Refused by a compatibility rule**, each with exit code 2, the `--json` error code `invalid_config`, the reason and what to choose instead:

- Railway for a Django or Gin backend on its own: Praxis writes the Railway project as code that the `railway` npm package runs, and such a project has no Node parts; choose Render or Docker, or a full-stack project;
- Clerk on Convex or Supabase with a Vue, Astro or Angular frontend (Next.js and Vite have it), and Clerk on Supabase with search, realtime, object-storage or fine-grained-auth, whose policies key rows to Supabase Auth users;
- social sign-in beside Clerk, which includes it;
- Railway and Render beside a serverless backend, and the capabilities a serverless platform manages itself (`praxiflow options` lists them per platform under `constraints.serverlessRefusals`; compliance-audit is one of them on Convex).

**Design kit content is temporary.** Most of `foundation.design` is placeholder content copied from a third-party design toolkit during development. `npm run release:check-placeholders` fails while it is in the templates, and the publish workflow runs it, so 2.0.0 is not published until it is replaced with Praxis's own.

The agent evaluation (`eval/`) is committed with its preregistration and calibration; its scored pilot has not run, so 2.0.0 makes no measured claim about agent outcomes.

## Owner checklist before publishing

The full pre-release checklist, in order, is in [`RELEASING.md`](../RELEASING.md#before-the-20-release-the-owners-checklist). For these notes:

- [ ] Both `package.json` versions are 2.0.0 and `package-lock.json` matches (`npm ci` succeeds).
- [ ] Every 2.0 slice is merged into `feat/praxis-2`, and `feat/praxis-2` into `main`; the two lists under "Known limitations" still match `praxiflow options --json` (`constraints.notAvailableYet`, `constraints.serverlessRefusals`) and the refusals in `cli/src/config/v4.ts`.
- [ ] GitHub Actions re-enabled and `main`'s required checks restored; CI green on the release commit, the runtime harness and the full-stack pairs included.
- [ ] A fresh project of each stack (Express, Django, Gin, Convex, Supabase) and one full-stack project passed its own CI on a first push to GitHub.
- [ ] The website copy reviewed, and the story films checked for the retired product names they may show (`web/public/films/praxis-flow-story.mp4` plays on the product page).
- [ ] Decide whether to run the evaluation pilot first; if it has run, replace the sentence above with its result.
- [ ] Pin the landing-page media: `npm --workspace cli run ui:media -- pin`, and check that the commit is on GitHub.
- [ ] The design kit's placeholder content replaced and its licence settled; `npm run release:check-placeholders` passes, and the package size budget is lowered again.
