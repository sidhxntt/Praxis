# Release notes: praxiflow 2.0.0 (draft)

> **Draft for the owner.** Not published, not tagged. Review it with the checklist at the end, adjust the wording, then use it as the body of the `cli-v2.0.0` and `v2.0.0` GitHub Releases ([`RELEASING.md`](../RELEASING.md)). The complete list of changes is the 2.0.0 section of [`cli/CHANGELOG.md`](../cli/CHANGELOG.md).

## Praxis 2.0: the architecture foundation for agentic development

Coding agents are fast, but they choose a different architecture on every prompt and skip the operational work production needs. Praxis 2.0 gives a project, and the people and agents working on it, one deliberate, documented, production-ready architecture, and keeps it enforced after day one.

Praxis 1.x was two products in one CLI: Praxis Flow for frontends, Express and full-stack projects, and Praxis Pro for the Django and Go production backends. 2.0 is **one product, Praxis**. The npm package and the command stay `praxiflow`, and it is still free and MIT-licensed.

```bash
npx praxiflow@2.0.0
```

## What's new

**Architecture is the first question.** Choose **server** (TypeScript + Express, Python + Django/DRF or Go + Gin, each with PostgreSQL) or **serverless** (Convex or Supabase), then the frontend if you want one (Next.js, Vite React, Vue, Astro or Angular). Every question has a flag: `--architecture`, `--stack`, `--platform`, `--auth`, `--auth-options`, `--capabilities`, `--infrastructure`, `--environments`.

**Every backend is production-ready.** There is no thin variant and no separate tier. Each server stack follows the same layout contract (composition root, config, platform, http, modules, jobs, db) in its own idiom and ships typed config with production guards, JSON logs with request IDs, one error envelope, health probes, security headers, rate limits, a PostgreSQL-backed `Idempotency-Key`, advisory locks, graceful shutdown, migrations as their own step, a non-root image installed from the lockfile and a CI with pinned actions and security scans. Convex and Supabase keep the same conventions in their own layouts, with rate limits and idempotency enforced in the database.

**All 29 capabilities on every server stack.** Express gains every capability Django and Gin had (background and scheduled jobs, email, object storage, search, realtime, Kafka, feature flags, seed data, Sentry, Prometheus, OpenTelemetry, ELK, compliance audit, nginx, load testing, synthetic monitoring, Kubernetes, Terraform and the reliability set). Convex and Supabase offer the ones that apply and refuse the rest with a reason. Each capability has a behavioural spec that runs against real services.

**A foundation agents can read, extend and check.**

- `praxis.architecture.json` describes the project's layers, rules, contracts, anchors, features, capabilities, commands and generators. `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, folder notes, decision records and the stack's enforcement config are written from it.
- `praxiflow add resource|endpoint|job|migration` (and `function`, `internal`, `rpc` on serverless) write feature code the Praxis way.
- `praxiflow verify` runs the static checks, the tests and the runtime probes and reports every finding with its file, line, rule and fix.
- dependency-cruiser, import-linter, go-arch-lint, ESLint rules or SQL and RLS checks, plus `praxiflow doctor --architecture`, fail CI on a layering violation.
- `praxiflow sync`, `explain` and `status` keep the agent files current and say where code belongs.
- Every one of these is an MCP tool (`praxiflow mcp`), and the Claude Code plugin's skill uses them.

**A better CLI.** A builder with back navigation and a plan screen that shows the folder tree and why each module was added, documented exit codes, `--json` schemas per command, and shell completion (`praxiflow completion bash|zsh|fish`).

## Breaking changes

- `praxis.config.json` is written as schema version 4. Versions 1 to 3 are still read.
- Server backends are TypeScript only. MongoDB and Memcached are no longer offered (PostgreSQL and redis-cache instead, each with a notice).
- The layout of every server backend changed, along with route paths (`/api/v1`), health paths (`/api/v1/health/{live,ready,startup}`), the error envelope and several environment variable names (`JWT_SIGNING_KEY`, `REDIS_URL`, `DATABASE_URL`, `CORS_ORIGIN`).
- Exit codes: an `add` conflict is 4, a failed install 5, a project command outside a project 2 (all were 1).
- `--type pro` and the other 1.x flags still work, with a deprecation notice.

## Upgrading from 1.x

1.x projects are not restructured in place. They keep working with `praxiflow doctor`, `diff` and `add`. To move one to the 2.0 layout, regenerate it from the same configuration into a new folder and move your code across:

```bash
cd my-1x-app
npx praxiflow@2.0.0 --config praxis.config.json --out ../my-app-2
```

The [migration guide](migration-from-1x.md) lists what normalises automatically, every rename and the steps.

## Known limitations in 2.0.0

These are refused with exit code 2 and a reason, and listed by `praxiflow options`:

- full-stack projects with Django or Gin (pair a frontend with Express, Convex or Supabase);
- Clerk and Supabase Auth on Django and Gin;
- Docker, Railway and Render targets for Django and Gin (they ship Compose and a Dockerfile);
- a Docker image of the frontend beside a serverless backend;
- Clerk beside Vue, Astro or Angular on a serverless backend;
- compliance-audit on Convex.

The agent evaluation (`eval/`) is committed with its preregistration and calibration; its scored pilot has not run yet, so 2.0.0 makes no measured claim about agent outcomes.

## Owner checklist before publishing

- [ ] The CLI slice has set both `package.json` versions to 2.0.0 and `package-lock.json` matches.
- [ ] Every 2.0 slice is merged into `feat/praxis-2`, and `feat/praxis-2` into `main`; the "Not available yet" list above and in the changelog still matches `praxiflow options --json` (`constraints.notAvailableYet`).
- [ ] `praxiflow upgrade` (spec 10.6): if the CLI slice shipped it, mention it under "Upgrading from 1.x"; if not, keep the `--config … --out` instructions.
- [ ] GitHub Actions re-enabled and the required checks restored on `main` (see [`RELEASING.md`](../RELEASING.md#before-the-20-release-re-enable-ci)); CI green on the release commit, including the runtime harness and the nightly matrix.
- [ ] The website copy (see the changed-pages list in the slice report) reviewed, and the story film checked for the retired product names it may show.
- [ ] Hero image licence (finding F15) still open: keep the NOTICE.
