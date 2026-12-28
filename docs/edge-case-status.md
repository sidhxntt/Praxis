# Edge-case analysis: status

> **Historical record of Praxis 1.x.** The findings below were made against 1.4.4 and closed in 1.4.5 and 1.4.6, and the page keeps the 1.x names they were reported under: "Flow" for the frontends and Express, "Pro" for the Django and Go production backends. Praxis 2.0 merged them into one product in which every backend is production-ready; [Migration from 1.x](migration-from-1x.md) maps the old names. 2.0 keeps the guarantees these fixes established (exact pins, lockfile-only installs, SHA-pinned actions, fingerprints, determinism and `doctor` exactness), and `praxiflow doctor` still detects and repairs the known defects in projects 1.x wrote.

The edge-case analysis of 20 December 2026 tested `main` at `84185bd` and the published `praxiflow@1.4.4`. It reported 30 findings (F1 to F30) and a set of section and gap items. This page records, for each one, whether it is closed, which pull request closed it, and what is left.

**Basis.** This is the final record. The first documentation pass (branch `docs/final-sweep`) checked `main` at `f5a0a2d`, after pull requests #88 to #115 merged on 20 December 2026, against that code and the built CLI. #97 to #99 were Dependabot pull requests that #107 superseded; #109, a Dependabot update to `actions/setup-node`, has since merged. #120 closed four items that were still open in the code, #121 two more (Yarn 1 workspace changes that `yarn.lock` misses, and Bun's local pin), and #123 added Netlify as a deployment target; they are recorded under [Package managers and deploy targets](#package-managers-and-deploy-targets-after-the-final-pass). #125 made generated Pro CI pass on its first push to GitHub, 1.4.5 was published from `main` on 21 December 2026, and generated projects were deployed to Vercel, Netlify, Railway and Render and tested against live Clerk and Supabase accounts (see [Real deploys and first pushes](#real-deploys-and-first-pushes-21-december-2026)); #131 fixed what the Clerk test found. The site and documentation were checked against `main` again after #133 (branch `docs/site-and-docs-refresh`). User-visible changes are summarised in [`cli/CHANGELOG.md`](../cli/CHANGELOG.md). All pull requests are on [GitHub](https://github.com/sidhxntt/Praxis/pulls?q=is%3Apr).

| PR | Branch | Scope |
| --- | --- | --- |
| #88 | `feat/hero-films` | Story films on the site, re-encoded under file names without spaces |
| #89 | `fix/flow-deploy` | Dockerfiles for every framework, database services in Compose, deploy files per package manager |
| #90 | `fix/flow-backend` | Prisma, `PORT`, self-hosted auth, the full-stack API link |
| #91 | `fix/composer-integrity` | Composer rules, `.gitignore` and `.gitattributes` in every project |
| #92 | `fix/cli-runtime` | Node 20, non-TTY runs, tool checks, failed installs, names, `--out`, gallery token, signals |
| #93 | `feat/design-reference` | Design tokens and `DESIGN.md` for every frontend, self-hosted fonts, sound off, picture `NOTICE` |
| #94 | `fix/pro-stacks` | Django pooling, Go `go.sum`, every Pro capability writes output, Pro Dependabot |
| #95 | `fix/flow-safety` | Patched framework pins, Flow tests, lint, CI and Dependabot, shadcn aliases |
| #96 | `fix/cli-audit` | Critical Vite advisory in the CLI lockfile |
| #100 | `fix/clerk-auth-401` | 401 instead of 500 for malformed Clerk tokens |
| #101 | `fix/package-managers` | pnpm, Yarn and Bun install policy, exact pins, Railway and Render databases |
| #102 | `feat/agent-docs` | `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`; resolved modules in `praxis.config.json` |
| #103 | `feat/lifecycle` | `praxiflow add`, `doctor`, `diff`, `client`; module changelog |
| #104 | `ci/generated-runtime` | Generated projects run against real services in CI; Kubernetes and Terraform validation |
| #105 | `feat/agent-cli` | Answer flags, `--json`, `--dry-run`, `schema`, presets, `propose`, MCP server, Claude Code plugin |
| #106 | `fix/pro-followups` | Every Pro capability exercised against real services; security fixes; object storage on Versity Gateway |
| #107 | `chore/deps-security` | Open Dependabot updates applied, every action pinned by SHA, the 59 Dependabot alerts on the repository's own lockfiles cleared |
| #108 | `docs/claims-and-release` | Docs, help and site claims (F27); website questionnaire from the CLI's catalog; 1.4.5 release prep (F4) |
| #110 | `feat/agent-docs-day-two` | Day-two commands and addable modules in `AGENTS.md`; MCP `add_module`, `doctor`, `diff`; doctor in generated CI; files Next.js rewrites |
| #111 | `feat/pro-openapi` | OpenAPI for every Go and Django route, checked in generated CI; the `praxiflow client` path from a Pro API to a Flow frontend |
| #112 | `ci/capability-probes-infra` | Functional probes for every Pro capability in the runtime harness; Checkov and strict tflint on generated Kubernetes and Terraform |
| #113 | `test/heroes-browser-package-weight` | Every hero opened in a browser (errors, axe, LCP, CLS, server HTML) with the fixes it found; package size budget; hero fonts stored once |
| #114 | `fix/fullstack-docker-pm` | Full-stack images built from the workspace root for every package manager; frozen-lockfile CI; Yarn 2+ refused; Astro browser globals |
| #115 | `fix/go-healthcheck-port` | The Go `healthcheck` subcommand follows `HTTP_ADDRESS` instead of always probing port 8080 |
| #117 | `feat/express-openapi` | OpenAPI for every Express route, checked by the generated tests; `praxiflow client` for Flow backends and full-stack workspaces |
| #118 | `feat/pro-lockfiles-checkov` | Pro images and Django CI install only from `pdm.lock` or `go.sum`; generated Pro CI runs Checkov with a `.checkov.yaml` of Praxis's accepted findings |
| #119 | `feat/lifecycle-exact-doctor` | Framework rewrites declared by each frontend module; fingerprints that keep `doctor` and `diff` exact with any version; `doctor --fix` as the migration path |
| #120 | `feat/package-manager-deploy` | After the final pass: Yarn 1 images install one workspace; `packageManager` pin with an install-time major guard; Vercel and Render install from the lockfile; Railway and Render build full-stack backends from the workspace root |
| #121 | `fix/yarn-bun-guards` | Yarn CI and full-stack Yarn images fail when a workspace's `package.json` disagrees with `yarn.lock`; Bun projects refuse another Bun major at `bun install` (root `preinstall`) |
| #123 | `feat/deploy-netlify` | Netlify as a deployment target: `netlify.toml` for every frontend framework, Netlify's own install kept to the lockfile, npm and Bun pinned |
| #125 | `fix/deploy-findings` | Generated Pro CI passes on its first push to GitHub, both stacks, every capability and none (see [First push of generated Pro CI to GitHub](#first-push-of-generated-pro-ci-to-github)); Railway projects install the `railway` package |
| #126 | `release/1.4.5` | The 1.4.5 changelog |
| #127 | `docs/real-deploys` | This page: real deploys, first pushes and the live Supabase test |
| #128, #130 | `fix/lookalike-script`, `fix/lookalike-2fa` | The look-alike script continues past a name npm refuses as too similar and keeps npm's two-factor prompt; `RELEASING.md` records how 1.4.5 was published |
| #131 | `fix/clerk-publishable-key` | A Clerk backend lists `CLERK_PUBLISHABLE_KEY`, which `@clerk/express` needs (every request answered 500 without it); `doctor --fix` adds it to older projects |
| #132 | `docs/render-deploy` | This page: the real Render deploy |

**Update after the final pass.** #117 to #119 closed items this page had listed as still open in the code. #118 closed two of them: Pro images installing without a lockfile, and generated Pro CI running Checkov with no accepted findings. They are recorded under [Trust: supply chain and security](#trust-supply-chain-and-security). The extended runtime tier, listed as still open before, completed on `main` for `698a4c2` (Generated Runtime run 50670192730): every job passed, including the all-capability Pro profiles with the Kafka and search probes, the other full-stack frameworks and the pnpm and recommended Compose runs.

**Status values.** *Closed*: fixed and verified. *Partly closed*: the code part is done and something named is left. *Owner*: needs a decision or an account only the owner has.

## Findings

| ID | Severity | Finding | Status | PR | Left |
| --- | --- | --- | --- | --- | --- |
| F1 | Critical | Flow backends with a database cannot start (Prisma config vs pin) | Closed | #90, #89, #101, #103 | Prisma 6.19.3 with `url = env("DATABASE_URL")` and `postinstall` generate (#90); Docker copies `prisma/` before install (#89); advisory overrides (#101); `doctor` flags old projects (#103) |
| F2 | Critical | Django Pro fails on its first database connection | Closed | #94, #103 | Tests and CI now run on PostgreSQL, so a regression fails CI; `doctor` flags old projects |
| F3 | Critical | No `.gitignore` in Flow output; npm drops Pro's | Closed | #91 | |
| F4 | High | npm `latest` (1.4.4) is not `main`; `RELEASING.md` describes another registry | Closed | #108, #126, #128, #130 | Versions are 1.4.5, `RELEASING.md` describes `publish-cli.yml`, `cli/CHANGELOG.md` lists the changes. 1.4.5 is npm's `latest` since 21 December 2026, published from `297d65f` on `main` (tags `v1.4.5` and `cli-v1.4.5`); the look-alike names are claimed (see [Trust: release state](#trust-release-state-f4)) |
| F5 | High | CLI crashes on Node 20.0 to 20.18 | Closed | #92, #108 | Verified on Node 20.0.0 in #108 (create, options, schema, dry run, add, doctor, diff, mcp). Generated projects need Node 22.12+; the docs and site now say so |
| F6 | High | A missing install tool deletes the composed project | Closed | #92 | Re-verified in #108: a failing `pdm` keeps the project and prints the command; a missing `go` writes nothing |
| F7 | High | Compose references a missing Dockerfile for Vue, Astro, Angular | Closed | #89 | |
| F8 | High | Docker with a database writes no database service | Closed | #89, #101 | Host ports overridable with `POSTGRES_PORT`/`MONGO_PORT` (#101) |
| F9 | High | Go next steps and CI fail on missing `go.sum` | Closed | #94, #115 | The Go Compose health check also follows `HTTP_ADDRESS` now (#115) |
| F10 | High | Six capabilities write nothing (by default) | Closed | #94, #108 | Each implies Kubernetes or Terraform; the site and questionnaire now show those implications |
| F11 | High | No agent-facing file in the generated repo | Closed | #102 | The files are a snapshot at generation time |
| F12 | High | Builder fails without a terminal | Closed | #92, #105 | Non-TTY usage (#92); flags for every question, `--json`, `--dry-run`, `schema`, `mcp`, plugin (#105) |
| F13 | High | `PORT=` in `.env.example` gives port 0 | Closed | #90 | |
| F14 | High | Names valid for npm but not for Compose, Kubernetes, Terraform | Closed | #92 | |
| F15 | High | Hero pictures from a third-party site with no licence | Closed | 2.0 | The heroes and their pictures are gone. The landing-page templates that replace them use artwork made for Praxis from design sources the owner licensed; `NOTICE` says so. **Owner:** one picture of that library remains on the website's home page (`web/public/images/praxis-orb.webp`, not in the package) |
| F16 | Medium | Self-hosted auth has no verification, rate limit or startup check | Closed | #90, #100 | Clerk answers 401 for malformed tokens (#100) |
| F17 | Medium | Full-stack output has no link between the apps | Closed | #90 | Angular keeps the API URL as a constant in `src/app/api.ts` |
| F18 | Medium | shadcn aliases do not resolve; duplicate component tree | Closed | #95 | |
| F19 | Medium | `Dockerfile.backend` in frontend projects; no `public/`; npm hard-coded | Closed | #89, #91, #101, #114 | Full-stack images build from the repository root (`context: .`, `dockerfile: backend/Dockerfile.backend`), copy the root manifest, lockfile and `pnpm-workspace.yaml`, and install only their package with a frozen lockfile. `docker compose build` and `up --wait` checked for Next + Express + PostgreSQL under npm, pnpm, Yarn 1 and Bun, plus a frontend-only Vue and a backend-only Express (#114) |
| F20 | Medium | Documented composer rules not enforced | Closed | #91 | See the composer rules below |
| F21 | Medium | Rerun nests the project; no version; run flags saved; removed styles | Closed | #92, #101, #102 | `--out`, `praxisVersion`, run flags dropped, nearest hero named (#92); exact pins (#101); resolved `modules` (#102) |
| F22 | Medium | No `add`, `doctor` or module changelog | Closed | #103 | `add` only adds: no replace, remove or project-type change. Projects from 1.4.4 and earlier migrate with `doctor --fix` (#119) |
| F23 | Medium | Flow output has no tests, lint or CI | Closed | #95 | |
| F24 | Medium | Gallery: no URL, any origin, Google Fonts | Closed | #92, #93 | |
| F25 | Medium | Generated CI pinned by tag, no dependency updates | Closed | #94, #95, #101, #114, #118 | Actions pinned by SHA; Dependabot in every project; Flow CI installs with a frozen lockfile (#114). Dependabot cannot update `pdm.lock`; Bun projects use its `bun` ecosystem, which reads the text `bun.lock` but not an older binary `bun.lockb`. Django CI now installs with `pdm install --check` (#118), so a Dependabot pip pull request fails until `pdm lock` is pushed to it; the README says so |
| F26 | Low | Splash and ANSI in CI; missing argument forms | Closed | #92 | |
| F27 | Low | Claims that differ from the code | Closed | #108 | See the claims table below |
| F28 | Low | Folder mode 700, no `.gitattributes`, no cleanup on Ctrl-C | Closed | #91, #92, #105 | |
| F29 | High | Every Flow frontend starts with a critical advisory | Closed | #95 | Astro keeps 3 to 6 moderate advisories (`css-what` via `svgo`) with no fix on the 7.x line |
| F30 | Low | Name and destination checked only at the end | Closed | #92 | |

## Claims that differ from the code (F27)

Each claim was checked against the code on this branch and, where it describes behaviour, by running the built CLI.

| Where | Claim | Status | PR |
| --- | --- | --- | --- |
| Flow film | The architecture is written down for you and your agent | True now: `AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md` in every project | #102 |
| Pro film and site | 29 capabilities to compose | True now: all 29 write output. The site reads the count from the CLI and says which add Kubernetes or Terraform | #94, #108 |
| Site FAQ | A working service with Docker Compose even with no capabilities | True now: Django minimal served 200 under Compose | #94 |
| Site FAQ and `engines` | Node.js 20 or newer | True for the CLI (verified on 20.0.0). The FAQ, README and docs add that generated projects need Node 22.12+ | #92, #108 |
| Site feature copy | Express with email and jobs | Removed: email and jobs are Pro capabilities | #108 |
| `generation-pipeline.md` | A failed install leaves the composed project | True now, and re-verified | #92 |
| `manifest-system.md` | Conflicts rejected, ambiguous anchors fail, tokens in paths, unselected scopes | Enforced; the doc describes unselected scopes as skipped, which is what the code does | #91 |
| `express-architecture.md` | Docker adds the selected database service | True now | #89 |
| `overview.md`, `terminology.md` | 40 UI styles | Corrected to 18 heroes (also `repository-map.md`) | #108 |
| `testing.md` | Nine adapters; an `astro-ts` matrix example | Corrected to the four React targets; the example was fixed in #104 | #104, #108 |
| Starter README | The template's design specification is included | True now: every frontend gets a real `DESIGN.md` and `theme.css` | #93 |
| Root and CLI versions | 1.4.1 and 1.4.2 | Both 1.4.5 | #108 |
| Docs, help and site after #110 to #115 | Written piecemeal by several branches | Rechecked against the code and the built CLI in the final pass: Docker from the workspace root, frozen installs and Yarn 1, the CI doctor step, OpenAPI on both Pro stacks, Checkov and strict tflint, the Go health check, package size, the Wiki page map, the website FAQ | `docs/final-sweep` |

This PR also corrected claims the report did not list: the `--help` text on `DESIGN.md`, the schema version in `praxis-pro.md`, `standard-projects.md` and `code-architecture.md`, the legacy code and splash in `code-architecture.md`, the install and Git defaults in `architecture.md`, the object-storage description (MinIO to Versity Gateway) in the CLI catalog, the unrelated crypto-dashboard text in `web/README.md`, and the `plugin/` note on which release has the `mcp` command.

## Section items

### Generator: composer rules (F20)

| Rule | Status | PR |
| --- | --- | --- |
| Dependency and script conflicts rejected | Closed | #91 |
| Ambiguous patch anchor fails | Closed | #91 |
| `$&` and `$$` inserted literally | Closed | #91 |
| Binary files detected by content | Closed | #91 |
| Executable bit preserved | Closed | #91 |
| Unparsable `package.json` is an error | Closed | #91 |
| Unselected scope skipped (no `Dockerfile.backend` in frontend projects) | Closed | #91 |

### Generated projects: smaller points

| Item | Status | PR |
| --- | --- | --- |
| `@map("_id")` on PostgreSQL | Closed: MongoDB only | #90 |
| Quick mode writes Vercel, Railway and Docker files | Closed: no deployment files | #90 |
| Printed next steps start only the frontend | Closed: root `dev` runs both | #90 |
| Django `runserver` points at host `postgres` | Closed: host run with services in Docker | #94 |
| `.env.example` carries a default password | Closed: secrets blank | #94 |
| Go module path `example.com/<name>` | Closed: derived from the name; `make module MODULE=...` | #94 |
| Django tests on SQLite hid F2; CI red on first push | Closed: tests and CI on PostgreSQL | #94 |

### Agent handoff

| Need | Status | PR |
| --- | --- | --- |
| A file the agent reads automatically | Closed: `AGENTS.md`, `CLAUDE.md` | #102 |
| A map of what is where and why | Closed: `ARCHITECTURE.md` | #102 |
| The rules it must not break; anchors explained | Closed | #102 |
| Commands to build, test and run | Closed; Flow projects also have tests now (#95) | #102 |
| Provenance | Closed: `praxisVersion` (#92) and `modules` (#102) | #92, #102 |
| A way to ask for more | Closed: `add`, `doctor` (#103); MCP server and plugin (#105). Generated `AGENTS.md` names `npx praxiflow@<version>` `add` (with the modules this project accepts), `doctor`, `diff`, `client` and `mcp`, and the MCP server has `add_module`, `doctor` and `diff` (#110) | #103, #105, #110 |
| Flags, `--json`, `schema`, `--dry-run`; valid values in errors | Closed | #105 |
| MCP server and Claude Code plugin | Closed, with day-two tools (#110) and `doctor_fix` (#119). 1.4.5, the first release with `mcp`, is on npm. **Owner:** load the plugin in a live Claude Code session (see [Owner actions](#owner-actions)) | #105, #110, #119 |

### Design reference

| Edge case | Status | PR |
| --- | --- | --- |
| Page two looks like a generic starter | Closed: `theme.css` tokens applied to the starter components | #93 |
| Hero props undocumented | Closed: props table in `DESIGN.md` | #93 |
| Starter `DESIGN.md` was a stub | Closed | #93 |
| Vue, Astro, Angular get no design reference | Closed: starter `DESIGN.md` and `theme.css`. Heroes stay React-only by design | #93 |
| Sound on by default | Closed: off in all 18 | #93 |
| Fonts from Google at runtime | Closed: self-hosted | #93 |
| Open DESIGN.md format | Closed: YAML token front matter | #93 |
| Picture licensing (F15) | Partly closed. **Owner** | #93 |

### Lifecycle

| Situation | Status | PR |
| --- | --- | --- |
| Add Redis, auth or a capability later (F22) | Closed: `praxiflow add` | #103 |
| Detect drift from `praxis.config.json` (F22) | Closed: `praxiflow doctor` | #103 |
| Rerun nests the project (F21) | Closed: `--out` | #92 |
| Config reused months later (F21) | Closed: `praxisVersion`, exact pins | #92, #101 |
| `--no-install` saved into the config (F21) | Closed | #92 |
| Removed style names fail (F21) | Closed: nearest hero named, schema version 3 | #92 |
| Fixed template bugs never reach old projects (F22) | Closed: module changelog read by `doctor` | #103 |
| First `next build` and `next dev` rewrite `tsconfig.json` and `next-env.d.ts` and add `frontend/AGENTS.md`, which `diff` reported as drift | Closed: shipped as Next.js 16.5 writes them; `doctor`, `diff` and `add` ignore what Next.js owns in them | #110 |
| Other frameworks' rewrites not recognised | Closed: each frontend manifest lists what its framework writes by itself (`rewrites`), found by installing, building, running `dev`, lint and test of every framework and language: Next.js `next-env.d.ts`, `tsconfig.json`, `AGENTS.md` blocks and `.next/`; Vite's `vite.config.*.timestamp-*.mjs`; Vue's `tsconfig.tsbuildinfo`; Astro's `.astro/`; Angular's `.angular/`. `doctor`, `diff` and `add` honour the list even where `.gitignore` does not cover it | #119 |
| `doctor` compares an older project with today's templates | Closed: generation records `praxis.fingerprints.json` (the SHA-256 of every file) and its digest in `praxis.config.json`; `doctor` and `diff` tell the project's edits, template changes (upgrades) and real problems apart with any version, and `add` keeps the fingerprints current. Without fingerprints they fall back to today's templates and name `npx praxiflow@<version> doctor` | #119 |
| No migration path for projects from 1.4.4 and earlier | Closed: `doctor --fix` applies the module changelog's repairs (F1, F2) to files still as Praxis wrote them, each fix whole or not at all, records fingerprints and migrates the record; `--force` for edited files. Django's F2 needs `--force` without fingerprints, since `base.py` differs per project | #119 |
| Express projects generated before #117 lack `openapi/openapi.yaml` and its test, so `doctor` reports them and `add` of a route module stops | Closed: `doctor --fix` creates the files today's templates write that the project never had, never over an existing file, and adds the dependencies they need (`yaml`) | #119 |

### Team consistency

| Situation | Status | PR |
| --- | --- | --- |
| Same version, same config: identical output | Closed: asserted by the determinism check | #104 |
| Different Praxis versions | Closed: version recorded, mismatch notice, `npx praxiflow@<version>` in the README; recorded fingerprints keep `doctor` and `diff` exact when another version runs them (#119) | #92, #102, #119 |
| A team standard (`extends`) | Closed | #105 |
| A new teammate clones the repo | Closed | #102, #90, #91 |
| Rules backed by lint and CI | Closed | #102, #94, #95 |
| Two teammates add the same capability | Closed: `add` | #103 |
| Code drifts from the config | Closed: `doctor`; every generated CI runs it with the recorded version, and passes with a notice until that version is on npm (#110) | #103, #110 |
| What did the agents change | Closed: `diff` | #103 |
| Teammates' machines differ (Node, tools, package managers) | Closed: Docker images, CI and the deploy files install the committed lockfile; Yarn means Yarn 1, and generation stops on Yarn 2 or later. `package.json` pins the package manager to an exact release (`packageManager`) and refuses another major at install time: npm (with `engine-strict`), pnpm and Yarn 1 through `engines` (#120), Bun through a root `preinstall` script (#121; see below). Pro images and Django CI install only from `pdm.lock` or `go.sum` (#118) | #92, #89, #101, #114, #118, #120, #121 |
| Generated inside an existing repository | Closed: `git init` skipped | #92 |
| Flow frontend and backend contract | Closed: `praxiflow client` from OpenAPI. Go `openapi.yaml` describes every route (health and each capability's, patched per capability; `TestOpenAPIDescribesEveryRoute` compares it with gin's routes); Django commits a warning-free drf-spectacular schema (`pdm run schema`, CI `pdm run schema-check`); both READMEs and `AGENTS.md` give `praxiflow client <backend>/openapi/openapi.yaml --out frontend/src/api`. Express backends ship `openapi/openapi.yaml` too (`backend/openapi/openapi.yaml` in a full-stack workspace): `/health` and every route `auth.self-hosted`, `auth.clerk`, `auth.supabase`, `cache.redis` and `cache.memcached` add, patched per module at the same `@praxis:openapi-*` anchors; the generated `test/openapi.test.ts\|js` walks Express's router stack with `START_SERVER=false` and fails when it and the file disagree. `expressOpenapi.test.ts` validates every TypeScript and JavaScript, standalone and full-stack variant against the OpenAPI 3.1 JSON Schema, compares its paths with the generated routes and runs `praxiflow client` on it. The backend README, the workspace README and `AGENTS.md` give the command (`--out frontend/lib/api-client` for Next.js, `frontend/src/api` otherwise) | #103, #111, #117 |
| Rerun of a `--no-install` config | Closed | #92 |

### Package managers and deploy targets (after the final pass)

These four were listed under "Still open in the code" in the final record. #120 closed them; what was checked locally and what was not is in the last column.

| Item | Status | PR | Verified |
| --- | --- | --- | --- |
| Yarn 1 images are large: no filtered install, so each full-stack image installed every workspace | Closed: a Yarn image copies only its own workspace's `package.json` (with the root manifest and the full `yarn.lock`) and runs `yarn install --frozen-lockfile`; Yarn 1 installs only the workspaces it finds and accepts the lockfile. The frontend image no longer copies `backend/prisma`. npm, pnpm and Bun images are unchanged apart from the pinned release | #120 | Real Yarn 1.22.22 on a composed Next.js + Express + PostgreSQL project: the frozen install succeeds with one workspace and leaves `yarn.lock` unchanged. `node_modules` (development install, `--ignore-scripts`): 852 MB for the whole workspace, 307 MB for the backend, 624 MB for the frontend; production install 629 MB, 195 MB and 433 MB. Docker backend image: 1.61 GB before, 768 MB after (`/app/node_modules` 1,000 MB to 377 MB), and the Prisma client loads in it. Next.js frontend image: 1.34 GB before, 955 MB after (`/app/node_modules` 743 MB to 502 MB), and it served `GET /` with 200. Image sizes are as `docker images` reports them on Docker 29 |
| No `packageManager` pin; nothing stopped another major | Closed: the install root's `package.json` sets `packageManager` to an exact release and `engines.<manager>` to its major; npm projects get `.npmrc` with `engine-strict=true`. The release is the recorded `packageManagerVersion`, else the installed tool's, else the default in `cli/src/composer/packageManagers.ts`, and is recorded in `praxis.config.json`. Dockerfiles install npm or Bun at that release or enable Corepack for pnpm and Yarn; CI uses `PACKAGE_MANAGER_VERSION` | #120 | npm 11.17 with `engines.npm: "10.x"` and `engine-strict` refuses `npm install` and `npm ci` (`EBADENGINE`); without `engine-strict` it only warns. pnpm 12.29 refuses a mismatched `engines.pnpm` (`ERR_PNPM_UNSUPPORTED_ENGINE`) with or without `engine-strict`, and pnpm 10.34 and 12.29 switch themselves to the pinned release. Yarn 1.22.22 refuses a mismatched `engines.yarn`; Yarn 4.19 run directly ignores both fields; Bun 1.3.14 ignores both. Generation with real npm, pnpm, Yarn 1 and Bun installs on Node 26 (npm with `engine-strict`) |
| Vercel and Render installed without a frozen lockfile | Closed: `vercel.json`'s `installCommand` and `render.yaml`'s `buildCommand` use the frozen install CI and Docker use; `.railway/railway.ts` sets `RAILPACK_NODE_NPM_INSTALL: "npm ci"` for npm (Railpack already installs pnpm, Yarn and Bun with a frozen lockfile). A Bun `render.yaml` sets `BUN_VERSION` | #120 | Each `installCommand` run from `frontend/` of a full-stack project installs the workspace from the root lockfile on all four managers. Every generated `vercel.json` and `render.yaml` (40 files: four managers, full-stack, backend-only and frontend-only, each database) validates against the published schemas (`openapi.vercel.sh/vercel.json`, `render.com/schema/render.yaml.json`, fetched 21 December 2026). Not deployed |
| Railway and Render root directory was `backend/` in a full-stack project | Closed: both build from the repository root, so the lockfile and install policy apply; build, start and pre-deploy commands select the backend workspace (`npm run --workspace backend`, `pnpm --filter ./backend run`, `yarn workspace <name>-backend run`, `bun run --cwd backend`), and Railway's `watchPatterns` and Render's `buildFilter.paths` list `backend/**` and the root install files. Backend-only projects keep plain commands | #120 | Render's build and start commands run from the root of a real install on all four managers: the backend builds, `/health` answers, and the server stops on `SIGTERM` sent to the command (`bun run --filter` did not pass it on, so Bun uses `--cwd`). The 24 generated `.railway/railway.ts` files type-check against `railway@3.26.0` (`railway/iac`); the fields follow Railway's Infrastructure as Code reference and Render's Blueprint spec, read on 21 December 2026. Not deployed to Railway or Render |

Two more were listed under "Still open in the code" after #120. #121 closed them.

| Item | Status | PR | Verified |
| --- | --- | --- | --- |
| Yarn 1's frozen install missed workspace changes: `yarn install --frozen-lockfile` fails when the root `package.json` disagrees with `yarn.lock`, not when a workspace's does (a Yarn 1 defect), so CI and the images caught a stale `yarn.lock` only for root dependencies | Closed: every Flow CI file has a step that runs only for Yarn, `yarn check --integrity` after the frozen install; it compares the lockfile the install resolved (recorded in `node_modules/.yarn-integrity`) with the committed `yarn.lock` and fails with an annotation naming the fix. A full-stack Yarn image installs one workspace, where that check fails even on an unchanged project, so each Yarn image instead runs a short `node -e` check before its install: every `dependencies`, `devDependencies` and `optionalDependencies` entry of its workspace's `package.json` must be a `name@range` key in `yarn.lock` (Yarn 1's own key format), otherwise the build stops naming the missing entries. The image check does not see a dependency removed from a workspace (a stale entry installs nothing); CI does. The README's Dependencies section and `AGENTS.md` describe the check | #121 | Real Yarn 1.22.22 on a composed Next.js + Express + PostgreSQL full-stack project, installed at generation. Unchanged, from an empty `node_modules`: the frozen install and `yarn check --integrity` pass and `yarn.lock` is unchanged. With `left-pad@1.3.0` added to `backend/package.json` and no `yarn.lock` update, the frozen install still passes and installs `left-pad` from the registry, and `yarn check --integrity` exits 1 ("Lock files don't match"); the same for `cors` changed to 2.8.5 in `backend/`, `yaml` removed from `backend/`, and `left-pad` added to `frontend/` devDependencies. A root change fails the frozen install itself. Rejected: `yarn check --verify-tree` passes the stale project (it compares `node_modules` with `package.json`, not with the lockfile); a non-frozen `yarn install` followed by a `yarn.lock` diff also detects it (the lockfile gains `left-pad`) but costs a second install and network access. The image check, run on the files a Yarn image copies (root `package.json`, `yarn.lock`, one workspace's `package.json`) as Docker runs it (continuation lines joined, `sh -c`): passes the unchanged backend and frontend, refuses `left-pad@1.3.0` in `backend/` and `typescript@5.9.2` in `frontend/` with their names, where the one-workspace frozen install accepts both. Generator tests run it on CRLF and LF lockfiles. After the merge review the backend image of that project was built with Docker (Docker 29): unchanged it builds; with `left-pad@1.3.0` added to `backend/package.json` the build stops at that step with "yarn.lock has no entry for left-pad@1.3.0 from backend/package.json". The generated CI has not run on GitHub |
| Bun's pin was not enforced locally: Bun reads neither `packageManager` nor `engines` | Closed, within what Bun allows: a Bun project's root `package.json` gets a `preinstall` script (first in `scripts`). Bun runs the root package's lifecycle scripts on `bun install` and names itself in `npm_config_user_agent` (`bun/1.3.14 …`); the script, run with `node -e` (Bun links itself as `node` when Node.js is missing), fails when that major differs from `engines.bun`, with a message naming the pin, the running Bun and https://bun.sh/docs/installation. It reads `packageManager` and `engines.bun` at run time, so it follows a raised pin; another package manager passes. Limits, stated in the README: Bun runs the script only after resolving, saving `bun.lock` and linking `node_modules`, so a plain `bun install` with another major exits 1 but may already have rewritten `bun.lock` (with `--frozen-lockfile` it cannot), and the root `postinstall` does not run; `--ignore-scripts` and a filtered `bun install --filter` (the full-stack images and `render.yaml`) skip it; another 1.x release is not stopped, as with the other managers' `engines` major. npm, pnpm and Yarn projects get no `preinstall`; an existing `preinstall` is an error, not overwritten | #121 | Bun 1.3.14 on composed full-stack (Next.js + Express + PostgreSQL) and backend-only projects. Ordering, on a one-dependency project: the root `preinstall` ran after "Saved lockfile" and with the dependency already in `node_modules`, and its exit 1 made `bun install` exit 1. With the pin matching (`engines.bun: "1.x"`): `bun install`, `bun install --frozen-lockfile` and `--frozen-lockfile --production` pass, also from `frontend/`. With `engines.bun` set to `2.x`: the same three, and `bun install` from `frontend/`, exit 1 with the message and leave `bun.lock` unchanged; `--frozen-lockfile --filter ./backend`, `--filter ./frontend` and `--ignore-scripts` pass without running it. Generation with Bun installs through the guard. `praxiflow doctor` reports 0 errors on freshly generated, installed npm, pnpm, Yarn and Bun projects (full-stack, and backend-only for Yarn and Bun), and after `praxiflow add cache.redis` on a Bun project. No image was built; CI's `setup-bun`, the images and Render install the pinned release, so the guard passes there |

#123 then added Netlify as a fifth deployment target, held to the same rules as the four above.

| Item | Status | PR | Verified |
| --- | --- | --- | --- |
| Netlify deployment target | Added: `--deploy netlify` (alone or with other targets), the builder, `praxiflow options`, the JSON Schema, `propose`, the MCP server and `praxiflow add deployment.netlify`; refused for backend-only projects, as Vercel is. `netlify.toml` at the repository root: publish `.next` (Next.js, served by Netlify's OpenNext adapter, declared as `[[plugins]] package = "@netlify/plugin-nextjs"` with no version, because Netlify adds it by itself only to sites created in its UI), `dist` (Vite, Vue, static Astro), `dist/app/browser` (Angular, the `app` project in `angular.json`); `/*` to `/index.html` (200, not forced) for Vite, Vue and Angular; `NODE_VERSION = "24"` as in the generated CI; `base = "frontend"` in a full-stack project. Netlify runs its own install and cannot skip it: `PNPM_FLAGS` and `BUN_FLAGS` are `--frozen-lockfile`; npm has no frozen `install`, so `NPM_FLAGS = "--dry-run"` and the command starts with `npm ci`; Yarn gets `YARN_FLAGS = "--frozen-lockfile --no-ignore-optional"` and a command that starts with `yarn install --frozen-lockfile --check-files`. Pin: `NPM_VERSION` and `BUN_VERSION` are the pinned releases (Netlify installs them); pnpm and Yarn run at `packageManager` through Corepack, which Netlify enables; `engines` and npm's `engine-strict` refuse another major. Netlify's package directory cannot be set in `netlify.toml` (UI only; the schema has no key), so the base directory alone selects the frontend | #123 | Generator tests: 72 generated `netlify.toml` files (five frameworks, TypeScript and JavaScript where offered, four package managers, frontend-only and full-stack) validate against Netlify's published schema (`open-api.netlify.com/netlify.schema.json`, fetched 21 December 2026, vendored as a test fixture) and match the framework's build output, the pinned release and CI's Node.js. Locally, with Node.js 24.24.0 and the pinned npm 11.17.0, pnpm 12.29.0, Yarn 1.22.22 and Bun 1.3.14, Netlify's install (`<manager> install <FLAGS>` in the base directory) then the build command, from a cleared `node_modules` and publish directory: Vite + npm (frontend), Next.js + pnpm (full-stack), Angular + Yarn (full-stack, PostgreSQL), Vue + Bun (frontend) and Astro + Yarn (frontend, JavaScript) each wrote the publish directory and left the lockfile unchanged. With a dependency added to `package.json` and no lockfile update: npm's `--dry-run` install wrote nothing and `npm ci` failed; pnpm (from `frontend/`) failed with `ERR_PNPM_OUTDATED_LOCKFILE`; Bun failed ("lockfile is frozen"); Yarn failed for a root change, and for a workspace change only `yarn check --integrity` (CI) fails, the Yarn 1 defect #121 records. Yarn 1.22.22 with `--ignore-optional` (Netlify's documented default) leaves out the native bindings and the Astro and Angular builds fail; a later `--no-ignore-optional` does not undo it, and a plain second frozen install does not restore them; `--check-files` does, so the Yarn command carries it, and the Angular and Astro runs pass with `--ignore-optional` prepended to `YARN_FLAGS`. `netlify build --offline` (netlify-cli 27.23.1, no login) passed on the Vite + npm project and, with `--filter <name>-frontend`, on the full-stack Next.js + pnpm project (Next.js Runtime 5.16.12 packaged the server handler) and the Angular + Yarn project. Deployed: Netlify sites created through its API (no UI), linked to private GitHub repositories and built remotely by Netlify. Angular + Yarn (frontend-only) answered 200, the single-page fallback worked and the `--check-files` build passed. Next.js + pnpm (full-stack, `base = "frontend"`, no package directory set on the site): without the plugin declaration the build reported ready with no functions deployed and the site answered 404 (Netlify uploaded `.next/` as static files; the site's plugin list was empty); with `[[plugins]] package = "@netlify/plugin-nextjs"` in `netlify.toml`, one function was deployed and the site answered 200, so the template now declares it. The remote build logs could not be read through the API, so the pnpm release Corepack ran on Netlify is not confirmed from the logs |

### Trust: release state (F4)

| Fact in the report | Status |
| --- | --- |
| npm `latest` is 1.4.4 from commits not on `main` | Closed: 1.4.5 is `latest`, published on 21 December 2026 from `297d65f` on `main`. The tag's workflow passed the check but npm refused `NPM_TOKEN`, so it was published by hand from that commit; `RELEASING.md` records it and says to renew the secret |
| `main` versions 1.4.2 and 1.4.1 | Closed: 1.4.5 (#108) |
| npm ships 40 brand-named styles | Closed: 1.4.5 ships the 18 heroes |
| Next publish needs 1.4.5+ | Closed: 1.4.5 (#108) |
| `RELEASING.md` describes GitHub Packages and `GITHUB_TOKEN` | Closed: describes `praxiflow` on npmjs.org with `NPM_TOKEN` (#108) |

### Trust: supply chain and security

| Item | Status | PR |
| --- | --- | --- |
| Look-alike names `praxisflow`, `praxis-flow`, `praxissflow` free on npm | Closed: the script ran on 21 December 2026. `praxisflow` and `praxissflow` are published and deprecated with "Run: npx praxiflow"; npm refuses `praxis-flow` to every publisher as too similar to `praxisflow` | #108, #128, #130 |
| Secrets (F3) | Closed | #91 |
| Authentication (F16) | Closed | #90, #100, #106 |
| Generated defaults: ports on all interfaces, `app` password unlabelled | Closed: loopback ports, labelled local defaults | #89, #94, #106 |
| Package weight; legacy code in `dist/` | Partly closed. Legacy code removed (#92). Hero fonts are stored once in `templates/ui.catalog/fonts/` and `dist/` no longer ships source maps or type declarations: 14.8 MB → 12.9 MB packed (17.9 MB unpacked), 1,144 → 989 files including `CHANGELOG.md`. `package.test.ts` asserts a 13.5 MB budget and that no WOFF2 ships twice. Left: the gallery previews (2.8 MB, used by the gallery at run time), next/vite copies of each hero component (about 0.6 MB packed), and the MCP SDK's dependencies | #92, #113 |
| gitleaks false positive on `docs/praxis-pro.md` | Closed: `.gitleaksignore` fingerprint and reworded line | #108 |
| Pro images resolve dependencies at build time: the Django Dockerfile ran `pdm install` from `pyproject.toml` without `pdm.lock`, the Go Dockerfile ran `go mod tidy` | Closed. The Django image copies `pdm.lock` and runs `pdm install --check --frozen-lockfile --prod --no-editable`; the Go image sets `GOFLAGS=-mod=readonly`, copies `go.mod` and `go.sum`, runs `go mod download` and `go mod verify`, and no longer tidies. Both stop with the command to run when the lockfile is missing (the `--no-install` case), and the Django image also when `pdm.lock` no longer matches `pyproject.toml`. Generation's install step writes the lockfile (`pdm install` creates `pdm.lock`, `go mod tidy` writes `go.sum`), so no lockfile is shipped per capability set; the README's Locked dependencies section and the `--no-install` next steps name the step. Django CI requires a committed `pdm.lock` and installs with `pdm install --check --frozen-lockfile`. The runtime harness writes the lockfile before every Pro Compose build. Verified locally: a Django project (background jobs, JWT, object storage, Prometheus, Kubernetes) and a Go project (background and scheduled jobs, JWT, seed data, Prometheus, Kubernetes) generated with install; `pdm lock --check`, `go build -mod=readonly ./...`, `go vet ./...` and `go mod verify` pass; both images built with Docker from the lockfile, with the locked versions and no dev packages; builds without `go.sum`, without `pdm.lock` and with a stale `pdm.lock` stop at the guard. On this pull request the Compose jobs built both Pro images on Linux from the lockfile the harness wrote, and the host runs of every Pro target passed. The install step runs after composition, so `praxis.fingerprints.json` does not list the lockfile: `doctor` and `diff` treat it as install output (`diff` names it, unchanged) and `doctor --fix` leaves it alone, which a test asserts for both stacks. `praxiflow doctor` flags older projects (`locked-image` in `module-changelog.json`), and `doctor --fix` patches their Dockerfile (and Django's CI install step) when the file is as Praxis wrote it | #118 |
| Generated Pro CI ran Checkov with no accepted findings | Closed. It failed for every Pro project, not only those with Kubernetes or Terraform: a local scan of fresh projects as the workflow runs it failed on the Dockerfile `HEALTHCHECK` (`CKV_DOCKER_2`), the OpenAPI file's global security (`CKV_OPENAPI_4`, `CKV_OPENAPI_5`) and Compose's local credentials (`CKV_SECRET_4`, `CKV_SECRET_6`), plus the harness's accepted findings and `CKV_K8S_21` on the raw base manifests. Each Pro project now gets `.checkov.yaml`, written from `cli/src/generator/checkov-accepted.json` for the modules it has (every project, Kubernetes, the chosen cloud), with each finding's reason as a comment; the workflow passes it as `config_file`. The harness's `CHECKOV_ACCEPTED` reads the same file. Findings accepted only for named resources moved from the harness's `resources` lists onto the resources (`checkov.io/skipN` annotations, `#checkov:skip` comments), so neither side skips them project-wide; a test checks the templates against the list. The harness now also scans each whole project with its `.checkov.yaml`. Verified locally, not on a pushed repository: Checkov 3.4.15 and the action's own image (`ghcr.io/bridgecrewio/checkov:3.4.9`) report 0 failed checks for both stacks with every capability on AWS, Azure and GCP, with Kubernetes alone and with no infrastructure; `infra.mjs --kubernetes` passes all eight profiles. `infra.mjs --terraform` was not run locally; on this pull request the `generated-runtime.yml` core tier passed, including that check for all three clouds (fmt, Checkov, init, validate, strict tflint and the new whole-project scan) and `--kubernetes`. `.checkov.yaml` is written in the staging folder before the fingerprints, so it is fingerprinted like any foundation file. `praxiflow doctor` flags older projects (`checkov-config`); `doctor --fix` creates `.checkov.yaml` and adds `config_file` to the workflow, leaving the per-resource annotations to copy by hand. A test takes a fresh project back to its earlier form and checks that `doctor --fix` restores the Dockerfile, the workflow and `.checkov.yaml` byte for byte | #118 |

### First push of generated Pro CI to GitHub

Until this pass no generated Pro workflow had run on GitHub; every check above ran locally or in Praxis's own `generated-runtime.yml`. Generated projects were pushed to two private test repositories, `sidhxntt/praxis-ci-check-go` and `sidhxntt/praxis-ci-check-django` (the run links below open only for their owner), each as a single fresh commit on `main`. The first pushes failed; the table lists what failed, in the order CI reached it, and the fix. Every fix is in the templates, `module-changelog.json` has an entry for each so `praxiflow doctor --fix` patches older projects, and `proCiFirstPush.test.ts` (with `firstPush.test.ts`) guards each one.

| Failure | Fix | PR |
| --- | --- | --- |
| Gitleaks, both stacks: `praxis.fingerprints.json` holds `path: sha256` lines, read as generic API keys whenever a path contains `api` | Pro projects ship `.gitleaks.toml`: the default rules plus an allowlist for that one file | #125 |
| golangci-lint, Go: errcheck on the Redis cache client's deferred `Close`, on `conn.CloseNow`, `conn.Close` and `subscription.Close` and the value received from a `chan error` in the realtime handler, and on the Elasticsearch ping's `response.Body.Close`; staticcheck SA1019 on the deprecated `elasticsearch.NewClient` | Close errors are discarded explicitly (`defer func() { _ = x.Close() }()`); the realtime pumps signal on a `chan struct{}`; the search client uses `elasticsearch.New(elasticsearch.WithAddresses(address))` | #125 |
| golangci-lint, Go: the action had no `version`, so it installed the newest golangci-lint and any release with new checks would fail every project | `version: v2.16.0` under the golangci-lint-action step, the only place the version is named | #125 |
| gosec 2.29, Go (found locally once lint passed): G704, SSRF via taint analysis, on the `healthcheck` subcommand's loopback request, whose `#nosec` named only G107 | `#nosec G107 G704` with the same reason | #125 |
| govulncheck, Go (found locally): Go 1.26.5's standard library has 25 vulnerabilities the code reaches (`net/http`, `crypto/tls`, `html/template` and others, fixed in 1.26.6 to 1.26.12) | CI sets up Go 1.26.12; `generated-runtime.yml` uses the same release, and a test keeps the two equal | #125 |
| Trivy, Django: 51 HIGH findings in the Debian packages of `python:3.13-slim`, every one `affected` or `fix_deferred` with no fixed version | `ignore-unfixed: true` on the Trivy step of both stacks. No project can fix these; a finding with a fixed version still fails | #125 |
| Trivy, Django: 5 HIGH findings in the base image's own pip (its vendored urllib3 2.7.0, msgpack 1.1.2 and setuptools 70.3.0) | The runtime stage runs `python -m pip uninstall --yes pip setuptools wheel` first; the application runs from the locked virtual environment and never installs a package | #125 |
| Trivy, Go (found locally): chi 5.2.2 in the `api` binary (GHSA-rjr7-jggh-pgcp, HIGH, fixed in 5.3.0), required by goth for social login | `go.mod`'s block of minimum patched transitive versions requires chi 5.5.0; `go mod tidy` drops it when nothing uses chi. Older projects: `go get github.com/go-chi/chi/v5@v5.5.0 && go mod tidy` (the changelog entry has no automatic repair, since `go.sum` changes too) | #125 |

Before pushing, each step was run locally on a freshly generated project, every capability with Kubernetes and Terraform on AWS and the minimal profile (`--capabilities none`): golangci-lint 2.16.0, govulncheck 1.10.0 and gosec 2.29.0 with Go 1.26.12, `go test -race`, `go mod tidy -diff`; ruff, mypy, bandit and pip-audit; and the Docker image of each scanned by Trivy 0.70.0 (trivy-action v0.36.0's default). With `ignore-unfixed` both all-capability images report 0 HIGH or CRITICAL findings; without it the Django image still reports the 51 unfixed Debian findings and no Python finding, since pip is gone.

The runs on GitHub, with every step green (Gitleaks, the stack checks, the Docker build, Trivy, Checkov, the Syft SBOM, and the doctor step, which at the time passed with a notice because 1.4.5 was not yet on npm):

| Repository | Profile | Run | Result |
| --- | --- | --- | --- |
| `praxis-ci-check-go` | Every capability, Kubernetes and Terraform (AWS) | [50756951928](https://github.com/sidhxntt/praxis-ci-check-go/actions/runs/50756951928) | Success |
| `praxis-ci-check-go` | Minimal (`--capabilities none`) | [50759125028](https://github.com/sidhxntt/praxis-ci-check-go/actions/runs/50759125028) | Success |
| `praxis-ci-check-django` | Every capability, Kubernetes and Terraform (AWS) | [50757135512](https://github.com/sidhxntt/praxis-ci-check-django/actions/runs/50757135512) | Success |
| `praxis-ci-check-django` | Minimal (`--capabilities none`) | [50757916810](https://github.com/sidhxntt/praxis-ci-check-django/actions/runs/50757916810) | Success |

The failing first pushes were Go [50748215819](https://github.com/sidhxntt/praxis-ci-check-go/actions/runs/50748215819) (Gitleaks) and [50749307243](https://github.com/sidhxntt/praxis-ci-check-go/actions/runs/50749307243) (golangci-lint), and Django [50748232297](https://github.com/sidhxntt/praxis-ci-check-django/actions/runs/50748232297) (Gitleaks) and [50749349565](https://github.com/sidhxntt/praxis-ci-check-django/actions/runs/50749349565) (Trivy). Only AWS was pushed; Azure and GCP differ only in Terraform, which Checkov already scans for all three clouds in `generated-runtime.yml`.

### What the foundation still needs: before the next release

| Checklist item | Status |
| --- | --- |
| F1 Prisma | Closed (#90) |
| F2 `CONN_MAX_AGE` | Closed (#94) |
| F3 `.gitignore` | Closed (#91) |
| F15 hero licence | Closed: the pictures were replaced |
| F6 keep the project on failure | Closed (#92) |
| F5 Node 20 | Closed (#92) |
| F13 `PORT` | Closed (#90) |
| F9 `go mod tidy` | Closed (#94) |
| F7, F8 Dockerfiles and database services | Closed (#89) |
| F10 quiet capabilities | Closed (#94) |
| F4 publish 1.4.5, `RELEASING.md`, look-alike names | Closed: published 21 December 2026; look-alike names claimed (#108, #128, #130) |
| F29 frontend pins and output audit | Closed (#95) |

### What the foundation still needs: then, in this order

| Item | Status | PR |
| --- | --- | --- |
| 1. Test that generated projects run | Closed: runtime, Compose, infrastructure and determinism checks, with capability probes, Checkov and strict tflint (#112). The workflow is not a required check; its `core` tier passes on pull requests, and its `extended` tier completed on `main` for `698a4c2` (see the update at the top of this page) | #104, #112 |
| 2. Write the map into the repo | Closed | #102 |
| 3. Let the agent drive | Closed | #105 |
| 4. Stay after day one | Closed | #103 |
| 5. Design reference past the hero | Closed | #93 |
| 6. Flow safety net | Closed | #95, #94 |
| 7. A path for builders who do not read code | Closed: `praxiflow propose` and the plugin's skill (keyword rules, no network) | #105 |

### Gaps in the analysis

| Gap | Status | PR |
| --- | --- | --- |
| Each Pro capability's code; no security review | Closed: every capability exercised on both stacks; line-by-line review with fixes (#106). The runtime harness now probes each capability's code against its real service in CI on both stacks: a job finished by the worker, a scheduled job registered, a JWT used, rotated and revoked, a WebSocket broadcast received, a Kafka message consumed, a document found, an email in Mailpit, an object read back from the S3 gateway, a feature flag evaluated, the metrics endpoint counting requests (#112). Kafka and search run on pushes to `main` and nightly, the rest on every pull request | #106, #112 |
| Kubernetes and Terraform not validated | Closed: `kubeconform -strict`, `terraform validate` and tflint for three clouds (#104); tflint fails on warnings and Checkov scans the rendered manifests and the Terraform for every cloud, failing on any finding not accepted with a reason; real findings fixed in the templates, among them Django pods that could not start under `runAsNonRoot` (#112). Not applied to a real cluster or cloud. Each generated project is also scanned whole with its own `.checkov.yaml`, as its CI runs it (#118) | #104, #112, #118 |
| Clerk, Supabase, Redis, Memcached, MongoDB not run | Closed. Redis, Memcached and MongoDB run in the runtime check; Clerk and Supabase are checked there without real accounts (start and refuse forged tokens). On 21 December 2026 both ran against live accounts: a real session token answered 200, a missing, malformed or tampered one 401. The Clerk test found that `.env.example` lacked `CLERK_PUBLISHABLE_KEY`, fixed in #131 (see [Real deploys](#real-deploys-and-first-pushes-21-december-2026)) | #104, #100, #131 |
| No Supabase access-rule guidance | Closed: with Supabase auth, `AGENTS.md` has a "Supabase access rules (RLS)" section (the service-role key stays on the server; RLS on every exposed table) | #102 |
| pnpm, Yarn and Bun untested | Closed for a full-stack, an Astro and an Angular project on all four, including the full-stack Docker images. Other frontends were only surveyed under pnpm | #101, #114 |
| Heroes in a browser | Closed: every hero built for `next-ts` and `vite-ts`, served and opened at 1440×900 and 390×844 (`heroesBrowser.test.ts`, `heroes-browser.yml`, not a required check): no console errors, no serious or critical axe violations, LCP ≤ 4 s and CLS ≤ 0.1, headline in the Next.js server HTML. Fixed what it found: contrast in six heroes, label-in-name in six, a prohibited `aria-label` in Quanta, hydration layout shifts in Alpina and Hana, a font-swap shift in Ora. Stale `--exclude` entries removed from `ci.yml` | #93, #113 |
| Website questionnaire mirrors the rules by hand; one deployment target | Closed: built from `praxiflow options --json`, multiple targets, Kubernetes/Terraform implications, drift test | #108 |
| Films add 57 MB under names with spaces | Closed: 14 MB under `web/public/films/` | #88 |
| Windows and macOS runs | Closed for a smoke test: a `generated-runtime.yml` job generates, installs, tests and builds a Next.js starter and two Express backends on `windows-latest` and `macos-latest`, and passed on GitHub (for example on #114). The full runtime check runs on Linux only | #104 |
| A real `docker compose up` | Closed: Flow per database, a pnpm full-stack workspace, Django and Go | #94, #104, #106, #114 |
| Praxis's own Vitest suite | Run in every pull request; 1,329 tests in 85 files pass (one file skipped) on `main` after #133, in the site and docs pass (947 in 73 files at the first final pass) | all |
| Interactive prompts under a real terminal | Closed: PTY tests on macOS and Linux | #105 |
| Reddit first-hand; other competitors | Not addressed: research, not code | |
| "Praxis Pro" reads as a paid tier | Closed: the owner kept the name; the site, READMEs, docs and `--help` say it is free (the licence has since changed, see [Licence](licence.md)) | #108 |

## Owner actions

Done since this list was first written: 1.4.5 published from `main`, the look-alike names claimed, the live Clerk and Supabase tests (with the fix in #131), and Dependabot #109 merged. Left:

- **F15 picture licence.** Closed in 2.0 by replacing the pictures. What is left is the ball on the website's home page (`web/public/images/praxis-orb.webp`), which came from the same library and is not in the package: settle its terms or replace it.
- **Load the plugin in a live Claude Code session.** Closed on 28 December 2026. `claude plugin validate`, `claude plugin marketplace add sidhxntt/Praxis` and `claude plugin install praxiflow@praxis` passed, and the server connected. A headless session loading `./plugin` with `--plugin-dir`, against published praxiflow 2.0.0, proposed and created a full-stack Express project, then ran `add_resource`, `verify` (fast), `add_module`, `doctor` and `diff` through it.
- **`NPM_TOKEN`.** Closed. The tag workflow for 1.4.5 was refused by npm and the version was published by hand ([`RELEASING.md`](../RELEASING.md)); the `cli-v2.0.0` tag workflow published 2.0.0 with the updated secret on 28 December 2026.
- **Secret-scan history.** gitleaks over the full history also reported a `password:` in a `filebeat.yml` from commit `dd5210b` (May 2025). Check whether it was ever a real credential, rotate it if so, and add its fingerprint to `.gitleaksignore` if accepted. The placeholder Clerk keys in `cli/scripts/runtime/verify.mjs` are already accepted there.

## Real deploys and first pushes (21 December 2026)

Generated projects were deployed to the real platforms, pushed to GitHub, and tested against live auth providers. Every test project was private or throwaway.

| Target | Project | Result |
| --- | --- | --- |
| Vercel | Next.js frontend, npm (`vercel deploy`) | Built with `npm ci` from `package-lock.json`; the page served |
| Vercel | Full-stack Vite + Express, pnpm, Root Directory `frontend` | Vercel read `packageManager` and installed with `pnpm install --frozen-lockfile` using pnpm 12.29.0, the pinned release, with no `ENABLE_EXPERIMENTAL_COREPACK`; the page served |
| Railway | The same full-stack project's backend (`railway config apply`, `railway up`) | `railway config plan` first stopped: `.railway/railway.ts` imports `railway/iac` and no project installed the package; fixed in #125 (`railway@3.26.0` as a root dev dependency). Railpack installed with the frozen pnpm lockfile, built from the workspace root, and `/health` answered `{"status":"ok"}` |
| Render | Full-stack Vite + Express + PostgreSQL, pnpm: `render.yaml` checked with Render's Blueprint validator, then a free web service and free PostgreSQL created through Render's API with the file's exact build and start commands | The Blueprint is valid, but as generated it sets no `plan`, so Render defaults to paid instances and asks for payment details; with `plan: free` the validator rejects `preDeployCommand`, which runs only on paid instances (the file's comment says so). The service built from the repository root with `pnpm install --frozen-lockfile --filter ./backend` on pnpm 12.29.0, the pinned release, generated the Prisma client, started, and `/health` answered `{"status":"ok"}` |
| Netlify | Angular frontend, Yarn 1; full-stack Next.js + pnpm (sites created through the API, built remotely from GitHub) | Angular served, client-side routes included. Next.js served 404 with no function until `netlify.toml` declared `@netlify/plugin-nextjs` (#123); then one function and 200 |
| GitHub Actions | Go and Django Pro, every capability and none | The first push failed: gitleaks read `praxis.fingerprints.json` as API keys, then golangci-lint (unpinned), gosec, govulncheck (Go 1.26.5), Trivy (unfixed Debian findings, pip in the Django image) and a chi advisory. #125 fixed each; all four runs passed every step |
| Supabase | Express + TypeScript backend with `auth.supabase`, against a new hosted project | A real session token: 200 from `/api/protected`; no token, a malformed token and a token with a tampered signature: 401. The project was deleted afterwards |
| Clerk | Express + TypeScript backend with `auth.clerk`, against a Clerk development instance (a user, a session and its token made through Clerk's Backend API) | As generated, every request answered 500: `.env.example` listed `CLERK_SECRET_KEY` only, and `@clerk/express` also needs `CLERK_PUBLISHABLE_KEY` ("Publishable key is missing"). The runtime harness had supplied that key itself. Fixed in the template, `doctor --fix` and the harness; then a real session token: 200 from `/api/protected`; no token, a malformed token and a tampered signature: 401. The test user was deleted |

## Still open in the code

- **Render's free instance type.** The generated `render.yaml` sets no `plan`, so Render proposes paid instance types when the Blueprint is created; with `plan: free` Render's validator rejects `preDeployCommand`, which runs only on paid instances. The file's comment says so and names the migration command to run by hand on the free type (the backend's `migrate` script on Express, `python manage.py migrate` on Django, `./bin/migrate` on Gin). Using the free type means editing the file: add `plan: free` and remove `preDeployCommand` (#132).
- **Package weight.** Partly closed (#113): the gallery previews (1.4 MB, read by the gallery at run time) and each landing-page template's core in TypeScript and JavaScript with its thin wrappers are still in the package, and the MCP SDK is still a dependency.

## Not verified live

These work as generated and are checked by tests or local runs, but were not confirmed on the real platform:

- **Netlify's package manager release.** Netlify's remote build logs were not readable through its API, so two points stay unconfirmed: that Netlify ran the pinned pnpm and Yarn releases through Corepack, as its documentation says, and whether a set `YARN_FLAGS` replaces Netlify's default Yarn flags (the Yarn build command works either way).
- **Yarn on Vercel.** Vercel was deployed with npm and pnpm only. If a Vercel build does not use the pinned Yarn release, set `ENABLE_EXPERIMENTAL_COREPACK=1` (see [Standard projects](project-shapes.md#deployment-modules)).
- **Kubernetes and Terraform.** Validated (`kubeconform -strict`, `terraform validate`, strict tflint, Checkov) for all three clouds and, in 2.0, for Express as well as Django and Gin, but not applied to a real cluster or cloud account. The Express `migrate` init container (`prisma migrate deploy` from the `praxis-migrate` image, read-only root filesystem, uid 65532) has not run in a cluster.
- **The Claude Code plugin.** See [Owner actions](#owner-actions).
