# Praxis edge case analysis

Dec 23, 2026 · Praxis 2.0, branch `feat/praxis-2` at `911240d2`

## Summary

The 1.x analysis of 20 December 2026 (kept unchanged at the end of this file) reported 30 findings. All are closed except F15, the picture licence, which needs the owner. The record of each fix is in [`docs/edge-case-status.md`](docs/edge-case-status.md). Praxis 2.0 rebuilt the product on top of those fixes: one architecture for every server stack, Convex and Supabase as serverless platforms, generators, `verify`, `doctor --architecture`, and the design kit for every frontend.

This pass lists only what still applies to 2.0. No critical defect is open in generated code. What is left is the release state, checks that only a real platform can give, and the design kit added on 23 December.

Counts: 0 critical, 3 high, 9 medium, 6 low.

**What holds up**

- The CLI suite passes: 2,602 tests in 166 files, 7 skipped.
- The same configuration generates byte-identical output on all 16 determinism configurations, frontend, backend, serverless and full-stack.
- The CI workflow of every generated project passes under `act`: Express, Django, Gin, Convex, Supabase and three full-stack pairs. Deploy jobs that need real secrets stop where they should.
- The runtime harness starts generated projects in Docker and probes their health endpoints and capabilities. Kubernetes manifests pass `kubeconform -strict` and Checkov for all three server stacks.

## How this was tested

| Layer | What was done |
| --- | --- |
| Test suite | `npm --workspace cli test` on the merged branch: 2,602 passed, 7 skipped |
| Determinism | `cli/scripts/runtime/determinism.mjs`: 16 configurations byte-identical across two runs |
| Generated CI | `act` 0.2.99 on `catthehacker/ubuntu:act-latest` (arm64), push event, one fresh project per stack and three full-stack pairs |
| Runtime | Runtime harness targets for Express, Gin and Django (host and Compose), and capability probes for jwt-auth, redis-cache, social-auth, fine-grained-auth, prometheus, background-jobs and sentry |
| Infrastructure | `kubeconform -strict` (1.33 schemas) on 12 profiles; Checkov |
| Design kit | A Next.js frontend-only project installed, type-checked, tested, built and linted; `doctor` exact on fresh frontend-only and full-stack projects |
| Reading | The design kit's skills and scripts, the release guard, `RELEASING.md`, the migration guide |

Evidence labels: **Ran** means reproduced by executing it. **Read** means found in the code or docs and not executed.

Not covered: a push to GitHub (Actions are disabled during 2.0 development), Windows, a real Kubernetes cluster or cloud account, a hosted Convex or Supabase deployment, and the agent evaluation (phase 7, skipped for now).

## Findings

| ID | Severity | What happens | Evidence | Fix |
| --- | --- | --- | --- | --- |
| E1 | High | `foundation.design` ships temporary content copied from a paid design toolkit: 127 marked files and a manifest of binary files. It cannot be published in an MIT npm package. `npm run release:check-placeholders` exits 1 on purpose, and `prepublishOnly` and the publish workflow run it | Ran | Replace the content with Praxis's own; the guard then passes and the package budget can come down |
| E2 | High | Two licences are unconfirmed, and they lead to the same seller: the hero pictures (F15 from 1.x; 45 template files reference the source) and the design-kit content (E1) | Read | **Owner:** confirm the terms for redistribution and commercial use, or replace both |
| E3 | High | No 2.0 generated project has been pushed to GitHub. `act` found three first-push defects that a real push would have found (Gin's `go mod tidy -diff`; gitleaks on the empty `JWT_SIGNING_KEY=`; gitleaks on test keys and passwords). All are fixed, which suggests `act` is a good stand-in. It cannot check what only GitHub does: actions resolving by SHA, token permissions, artifact upload, Dependabot, required checks | Ran with `act` | Re-enable Actions and push `feat/praxis-2` and one generated project per stack |
| E4 | Medium | Every server stack's preStop hook uses Kubernetes' built-in sleep action (`lifecycle.preStop.sleep`), because the Express and Gin images are distroless and have no `sleep` binary. The action is on by default only from Kubernetes 1.30. The generated Terraform clusters default to 1.34 (AKS) and 1.35 (EKS), but a team applying the manifests to an older cluster of its own will have them refused | Read | State the 1.30 minimum in the generated Kubernetes README and in `docs/` |
| E5 | Medium | Prisma 7.10.1 still pins vulnerable `effect` and `mysql2`. Express overrides them with scoped `parent>child` keys (`@prisma/config>effect` 3.22.6, `prisma>mysql2` 3.26.1). When Dependabot moves Prisma, an override can force an old version onto a Prisma that needs a newer one, or outlive its reason | Read | Record in the module changelog when to drop each override; `doctor` can flag a stale one |
| E6 | Medium | The design kit adds 408 files and about 6.8 MB to every frontend and full-stack project (2.3 MB of UI sounds, 1.8 MB of fonts). The npm package grows from about 13.8 MB to 18.75 MB packed, which every cold `npx praxiflow` downloads | Ran | When the content is replaced, keep fonts and audio optional or fetch them on first use |
| E7 | Medium | The design kit's scripts never ran in a generated project. Their `doctor.mjs --fix` installs `playwright-core` into the skill folder without a lockfile, an exception to the lockfile-only rule. Project lint ignores `.claude/**`, which hid 67 lint errors in those scripts. `ui-sound` ships `.m4a` only, which Firefox on Linux may not play without system codecs | Ran (lint); Read (rest) | Run the scripts once in a generated project; pin `playwright-core` with a lockfile in the skill; decide on `.wav` |
| E8 | Medium | Not checked: whether `doctor --fix` or `upgrade` on a project from 1.x adds the 408 design-kit files. `doctor --fix` creates "the files today's templates write that the project never had", so an old frontend project may receive the whole kit on its first `--fix` | Read | Test it; if it does, make the kit opt-in for existing projects (`praxiflow add foundation.design`) |
| E9 | Medium | 2.0 has not run on Windows. The 1.x Windows and macOS smoke job lives in `generated-runtime.yml` and needs Actions | Read | Run the job once Actions are back |
| E10 | Medium | No 2.0 project was deployed for real. Convex and Supabase deploy jobs stop at missing secrets by design; Kubernetes and Terraform are validated but not applied. The 1.x real deploys (Vercel, Netlify, Railway, Render, live Clerk and Supabase) covered Express-era output only. Carried from 1.x: Render's free plan rejects `preDeployCommand` | Read | Deploy one serverless project of each platform and one server project to a real cluster before calling 2.0 production-proven |
| E17 | Medium | After the design kit was added, only the Next.js frontend-only project was installed, built and linted for real. Vite, Vue, Angular and Astro, and the full-stack pairs, are covered by generation, `doctor` and determinism tests, which check the files, not an install or a build with the kit in place. Their ESLint configs gained the `.claude/**` ignore and were not run | Read | Install, build and lint one project per frontend, and one full-stack pair, with the kit |
| E18 | Medium | The final combined branch re-ran the runtime harness only for the stacks the last changes touched (Express, Gin, Django and their capability probes). Convex, Supabase, the full-stack Compose targets and the remaining capability specs last passed on earlier waves, before the design kit and the gap fixes merged | Read | Run the full runtime tier once on the merged branch |
| E11 | Low | Next.js and Vite lint on ESLint 10 through successor plugins that are young: `@eslint-react/eslint-plugin` 5.30.8, `eslint-plugin-import-x` 4.19.0, `eslint-plugin-jsx-a11y-x` 0.2.1. Hero projects now show 112 `no-array-index-key` and 16 `web-api-no-leaked-timeout` warnings; lint still passes | Ran | Watch the plugins; turn the two rules off for heroes if the warnings are noise |
| E12 | Low | A 1.x configuration with MongoDB or Memcached is read as PostgreSQL or Redis, with a notice. The data migration is manual, as `docs/migration-from-1x.md` says | Read | By design; keep the notice |
| E13 | Low | Design-hook findings on the hero gallery (low contrast, cramped padding, Inter, glow) stand, because spec D8 locks its design | Read | Revisit when D8 is reopened |
| E14 | Low | Six documents do not mention the design kit: `README.md`, `cli/README.md` (the npm page), `docs/release-notes-2.0.0.md`, `docs/cli-commands.md`, `plugin/skills/praxiflow/SKILL.md`, `web/README.md` | Ran (search) | One documentation pass |
| E15 | Low | Under heavy machine load the CLI suite is slow and the cold-start test is flaky; two test timeouts were raised (600 s and 90 s) | Ran | Developer-side only; split the slow matrices if it gets worse |
| E16 | Low | The agent evaluation has not run, so there is no measured evidence that agents do better on Praxis. The site, READMEs and release notes make no such claim today | Ran (search) | Keep claims to what Praxis does until the pilot runs |

## Owner actions

Carried from 1.x and still open:

- **Picture and design-kit licences** (E2).
- **Load the plugin in a live Claude Code session** and run `add_module`, `doctor` and `diff` through it.
- **Confirm `NPM_TOKEN`** on the next release tag.
- **Secret-scan history.** A `password:` in a `filebeat.yml` from commit `dd5210b` (May 2025): check whether it was ever real, rotate it if so, and accept its fingerprint in `.gitleaksignore`.

New in 2.0:

- Replace the design-kit content (E1), then re-enable Actions and push (E3, E9).

## Before the 2.0 release

- [ ] E1: replace the placeholder content; `release:check-placeholders` passes
- [ ] E2: settle both licences
- [ ] E3: a real push of `feat/praxis-2` and of one generated project per stack
- [ ] E14: the six documents mention the design kit
- [ ] E4: the Kubernetes 1.30 minimum is written down
- [ ] E8: `doctor --fix` on a 1.x frontend project checked for the kit
- [ ] E17, E18: every frontend built with the kit; the full runtime tier on the merged branch

## The 1.x analysis (20 December 2026)

The original report follows unchanged, one heading level down. Every finding in it is closed in 1.4.5, 1.4.6 or 2.0, except F15 (E2 above); see [`docs/edge-case-status.md`](docs/edge-case-status.md).

Dec 20, 2026 · @Siddhant Gupta

### Summary

The generator itself is sound, but the projects it writes fail on the most common paths, and a generated repo gives an agent almost nothing to read. Praxis promises a foundation that is checked, written down and wired. Today the checking stops at composition: nothing in the test suite installs, boots or connects a generated project.

**What holds up**

- 7,072 Flow configurations and 2,242 Pro capability sets were generated. No valid configuration failed to compose.
- Vue, Astro, Angular, Vite and Next.js starters install and build. Express variants type-check.
- Go/Gin builds, vets and passes its tests at minimal, recommended and maximal capability sets, and ran against a real PostgreSQL.
- Composition is atomic as documented. A failed compose leaves nothing behind.

**What breaks first**

- Every Flow backend with a database, including the `--quick` default, cannot start. The Prisma config file does not match the pinned Prisma version (F1).
- Every Django Pro backend fails on its first database connection, so `docker compose up` never serves a request (F2).
- No Flow project has a `.gitignore`, and the published package drops the Pro one. `.env` and `node_modules` are one `git add` from being committed (F3).
- The npm package is not the product on the site. `latest` is 1.4.4, cut from commits that are not on `main`, with 40 brand-named styles instead of the 18 heroes (F4).

**What the foundation goal still needs**

- An agent-facing map inside the generated repo. There is no `AGENTS.md`, `CLAUDE.md` or architecture file today (F11).
- A CLI an agent can drive. Without a terminal the builder exits with a TTY error (F12).
- A way to add a capability after day one. Without it the agent guesses again on the second feature (F22).

Counts: 3 critical, 13 high, 10 medium, 4 low. Every critical and high finding was reproduced by running the code unless marked as read.

### How this was tested

The analysis covers `main` at commit `84185bd` and the published `praxiflow@1.4.4`, on Linux with Node 22, Go 1.26 and Python 3.13.

| Layer | What was done |
| --- | --- |
| Reading | All of `cli/src`, the 73 manifests, `docs/`, the site copy, the CI workflows and both films |
| Flow matrix | Every project type, language, framework, database, auth, cache and deployment subset: 7,072 configurations, 5,316 valid |
| Pro matrix | Each of the 29 capabilities alone, all 406 pairs, each capability with Terraform on 3 clouds, and 600 random sets, on both stacks |
| Real builds | `npm install` and build for the quick-mode project, Vue, Astro, Angular, Vite and four Express variants |
| Real runs | Express started as its README says; Django migrated against PostgreSQL 16; the Go API served its health endpoints against PostgreSQL 16 |
| Published package | Tarball contents compared with `main`; CLI started on Node 20.10, 20.18 and 20.19 |
| User research | Developer surveys, security reports, breach write-ups and forum threads on building with AI agents |

Evidence labels used below: **Ran** means reproduced by executing it. **Read** means found in the code and not executed.

Not covered: Windows and macOS runs, `docker build` (no Docker daemon here), `kubectl apply`, `terraform validate`, live Clerk, Supabase, Redis or Memcached, the hero visuals in a browser, and Praxis’s own Vitest suite.

### Top findings

Sixteen findings are critical or high. Fifteen are in this table; the sixteenth, F29, came from a second pass and is described under “Gaps in this analysis”. The three critical ones stop a default project from running or expose secrets.

| ID | Severity | What happens | Who hits it | Evidence |
| --- | --- | --- | --- | --- |
| F1 | Critical | Flow backends with PostgreSQL or MongoDB cannot start: `prisma generate` fails, then the server throws “@prisma/client did not initialize yet” | Everyone using `--quick` or choosing a database | Ran, on `main` and 1.4.4 |
| F2 | Critical | Django Pro fails on its first database connection: “Pooling doesn’t support persistent connections” | Every Django Pro user | Ran against PostgreSQL 16, on `main` and 1.4.4 |
| F3 | Critical | No `.gitignore` in any Flow project; npm strips the Pro one | Every user who commits | Ran, 5,316 of 5,316 Flow outputs |
| F4 | High | npm `latest` (1.4.4) was cut from commits not on `main` and ships 40 brand-named styles; the site describes `main` | Everyone running `npx praxiflow` | Ran |
| F5 | High | The CLI crashes at startup on Node 20.0 to 20.18, though it declares Node 20 or newer | Users on older Node 20 | Ran on 20.10 and 20.18 |
| F6 | High | A missing install tool (`pdm`, `go`, `git`, `pnpm`) deletes the project that was just composed | Pro users without the toolchain | Ran with `pdm` absent |
| F7 | High | Docker with Vue, Astro or Angular writes a compose file pointing at a Dockerfile that does not exist | 1,330 Flow configurations | Ran |
| F8 | High | Docker with a database writes no database service and leaves `DATABASE_URL` blank | 1,920 Flow configurations | Ran |
| F9 | High | The printed Go next steps fail with “missing go.sum entry”; the generated CI runs the same failing sequence | Every Go Pro user outside Docker | Ran |
| F10 | High | Three capabilities write nothing in any configuration; three more write nothing without Kubernetes. Five of the six are pre-ticked | Most Pro users who accept defaults | Ran |
| F11 | High | The generated repo has no agent-facing file: no `AGENTS.md`, `CLAUDE.md` or architecture map | Every agent that opens the repo | Ran |
| F12 | High | The interactive builder exits with “TTY initialization failed” when no terminal is attached | Agents and CI calling `npx praxiflow` | Ran |
| F13 | High | Copying `.env.example` to `.env`, as the README says, makes Express listen on a random port and log `localhost:0` | Every Flow backend user | Ran |
| F14 | High | Names such as `My_App.v2` pass validation but are invalid as Compose project, Kubernetes namespace and npm package names | Users who capitalise or use dots and underscores | Ran generation; target naming rules read |
| F15 | High | All 62 hero pictures download from a third-party site, with no licence or attribution in the repo; the heroes are labelled “original” | You, at the next release | Read |

The ten medium and four low findings sit in the sections that follow.

### Generator

In about 9,300 runs the resolver and composer never crashed, never left a partial project and never emitted an unresolved token. The generator’s problems are at its edges: what npm does to the package, what happens after composition, and what the composer would allow but today’s templates do not trigger.

| ID | Severity | Cause | Fix |
| --- | --- | --- | --- |
| F3 | Critical | No Flow module ships a `.gitignore`. The only one, in `pro.core`, is removed by `npm publish`, which never packs files with that name | Store it as `gitignore` and rename during compose; add one per framework; assert on the packed tarball in `package.test.ts` |
| F5 | High | `dist` is CommonJS and calls `require("chalk-animation")`, an ESM-only package. Node allows that only from 20.19 | Load the splash with a dynamic `import()` or drop it; or raise `engines` to `>=20.19` and say so on the site |
| F6 | High | `generateProject` removes the destination when the install or `git init` step throws. The pipeline doc says the composed project remains | Keep the project, print the failed command and how to rerun it; check for the tool before composing |
| F12 | High | With no terminal, `@clack/prompts` throws `uv_tty_init returned EINVAL` after the splash | Detect a non-TTY and print the non-interactive usage; see the agent handoff section |
| F14 | High | One regex validates the name for every target. Compose, Kubernetes, npm and Terraform each have stricter rules | Validate per target, or derive a slug for infrastructure names and keep the display name separate |
| F20 | Medium | The composer does not enforce what the docs state. See the list under this table | Enforce each rule in `compose.ts` and add a failing test per rule |
| F24 | Medium | The gallery waits five minutes if the browser never opens and never prints its URL. `POST /select` accepts any origin. Live previews load Google Fonts | Print the URL and offer a key to fall back; require a per-session token; bundle the fonts |
| F26 | Low | A 2.5 second splash and ANSI codes run in CI and with `--config`. `--version` and `--config=file` are rejected, and `--help` after a name is an error | Skip the splash when not interactive; add the three argument forms |
| F28 | Low | Project folders are created with mode 700. No `.gitattributes`, so a CRLF checkout breaks patch anchors that contain `\n`. No signal handler removes staging on Ctrl-C | Set mode 755 after rename; add `.gitattributes`; clean staging on SIGINT |

**Composer rules that are documented and not enforced (F20).** None is triggered by the current 73 manifests; I scanned all 215 patches, every package contribution and every template file. Each one becomes live as the template library grows.

- Dependency and script conflicts are overwritten by the later module. The docs say they are rejected.
- A patch anchor that appears twice patches the first match. The docs say an ambiguous target fails.
- `String.replace` treats `$&` and `$$` in the replacement text as patterns, so a patch containing them is silently altered.
- Files are read as UTF-8 unless the extension is on a 15-item list. A PDF, `.glb` or `.wasm` in a future template would be corrupted.
- The executable bit is dropped. `manage.py` is committed as executable and arrives as `rw-r--r--`.
- A `package.json` that fails to parse is replaced with an empty object, without an error.
- A module with scope `backend` writes into the root of a frontend-only project. That is how a frontend project with Docker receives a `Dockerfile.backend` (F19).

### Generated projects: Praxis Flow

Flow frontends build cleanly; Flow backends are where a new user stops. All five frontend starters installed and built first time. The backend fails as soon as a database, Docker or the README’s own setup steps are involved.

| ID | Severity | Cause | Fix |
| --- | --- | --- | --- |
| F1 | Critical | `prisma.config.ts` imports `env` from `prisma/config` and the schema has no `url`. The pinned `prisma@6.12.0` exports only `defineConfig`. `db:generate` and `db:migrate` both fail, and `tsc` still passes against the stub client | Make the config and the pin agree; run `prisma generate` on `postinstall` and in the Dockerfile; ship a first migration |
| F7 | High | `deployment.docker` has frontend overlays for `next` and `vite` only, but the compose file always references `Dockerfile.frontend` | Add Dockerfiles for Vue, Astro and Angular, or reject Docker for them in the resolver |
| F8 | High | The Docker module patches in a cache service and never a database. `express-architecture.md` says it adds both | Add `postgres` and `mongo` services with a health check and an internal `DATABASE_URL` |
| F13 | High | `.env.example` contains `PORT=`. `Number(process.env.PORT ?? 3000)` turns the empty string into 0 | Write `PORT=4000` in the example and treat an empty value as unset |
| F16 | Medium | Self-hosted auth has register and login only. Nothing verifies a token, limits attempts or normalises the email. A missing `JWT_SECRET` is found after the user row is written | Add a `requireAuth` middleware and one protected route, check the secret at startup, add a rate limit |
| F17 | Medium | Fullstack output is two apps with no link: no API URL in the frontend, no CORS in the backend, no example call. Both default to port 3000 outside Docker | Add `NEXT_PUBLIC_API_URL` or a dev proxy, CORS for the frontend origin, one typed fetch, and a root `dev` script that runs both |
| F18 | Medium | `components.json` uses `@/` aliases, but `tsconfig.json` has no `paths`, so components added with the shadcn CLI will not resolve. The button exists twice, in `components/ui` and `src/components/ui` | Add the alias and keep one component tree |
| F19 | Medium | A frontend-only project with Docker receives a `Dockerfile.backend`. `Dockerfile.frontend` does not copy `public/`, so hero pictures would be missing in the image (read, not built). Dockerfiles, `vercel.json`, `railway.json` and `render.yaml` call `npm` even when pnpm, Yarn or Bun was chosen | Scope the backend overlay to projects with a backend; copy `public/`; template the package manager |
| F23 | Medium | Flow output has no tests, no lint and no CI. Pro has all three | Ship one health test, a lint config and a minimal workflow per framework |

F1 and F2 share one root cause: Praxis’s tests assert on file contents and never run the generated toolchain against a database. The UI matrix already builds 76 projects in CI. The same pattern applied to backends would have caught both.

Smaller points: the auth `User` model gets `@map("_id")`, a MongoDB convention, on PostgreSQL too. Quick mode adds Vercel, Railway and Docker files nobody asked for. The printed next steps start only the frontend.

### Generated projects: Praxis Pro

Pro’s output is the stronger half of the product, with one blocking defect on Django and one promise it does not keep. The Go stack is in good shape: after `go mod tidy` it built, vetted and tested at all three capability levels, formatted cleanly under `gofmt`, and answered `live`, `ready` and `startup` against PostgreSQL.

| ID | Severity | Cause | Fix |
| --- | --- | --- | --- |
| F2 | Critical | `config/settings/base.py` sets `CONN_MAX_AGE: 60` together with `OPTIONS: {"pool": True}`. Django 6 refuses that pair on the first connection. The compose command runs `migrate` first, so the API container exits. Removing `CONN_MAX_AGE` made all migrations apply | Drop `CONN_MAX_AGE` when pooling is on; add a test that migrates against PostgreSQL |
| F9 | High | No `go.sum` is generated, and `go.mod` lists direct dependencies only. `go mod download` followed by `go run ./cmd/api` fails. The generated CI runs `go mod download` then `go vet`. The Dockerfile runs `go mod tidy`, so only the Docker path works | Print `go mod tidy` as the next step and run it as the install step; have CI fail with a clear message when `go.sum` is missing |
| F10 | High | No manifest in `cli/templates` selects on `disaster-recovery`, `edge-protection` or `database-resilience`. `autoscaling`, `high-availability` and `cloud-secrets` are referenced only inside the Kubernetes module. The README still lists all of them as effective capabilities | Make each one imply Kubernetes, or hide it until Kubernetes is chosen; remove or implement the three empty ones |
| F25 | Medium | Generated CI gates on `pip-audit`, Trivy at HIGH and `govulncheck@latest`, while dependencies are pinned exactly and no Dependabot or Renovate config is written. A project generated today goes red when the first advisory lands on a pin. Actions are referenced by tag, not by commit | Write a dependency-update config into every project; pin actions by SHA as Praxis’s own publish workflow does |

**Why F2 was invisible.** `config/settings/test.py` swaps the database for in-memory SQLite, so `pytest` passes while the PostgreSQL path is broken. The generated CI is not green either: its `makemigrations --check` step uses the development settings and stops on the same error, so a Django project is red on its first push. The Pro film’s line is “It deploys. But will it hold?” This is that case inside the product.

**Why F10 matters more than its size.** The Pro film criticises an AI that “added jobs with nothing to run them”. Selecting “Multi-region disaster recovery” in Praxis produces no file in any configuration. `capability-architecture.md` states that an enabled capability must be executable and not merely documented. Three of 29 break that rule always, and three more break it by default.

Smaller points: the Django next step, `pdm run python manage.py runserver`, points at a database host named `postgres` that only exists inside Compose. `.env.example` carries a default password although `operations.md` says it holds names only. The Go module path is `example.com/<name>` and needs renaming before the code is imported anywhere.

### Agent handoff

An agent that opens a generated repo learns the stack from `praxis.config.json` and little else. The Flow film shows an “Agent Wiki” panel titled “How my-app is put together”. That document does not exist in the output.

| What an agent needs | What the generated repo has | Gap |
| --- | --- | --- |
| A file it reads automatically | None. No `AGENTS.md`, `CLAUDE.md` or rules file | F11 |
| A map of what is where and why | `README.md` with setup steps. Pro adds `docs/operations.md` | No architecture file; request flow, startup and shutdown order are undocumented in the repo |
| The rules it must not break | `// @praxis:imports` style anchors left in source, unexplained | An agent cannot tell whether they are load-bearing |
| Commands to build, test and run | Scripts in `package.json`; nothing for Flow tests because there are none | No single place states them |
| Provenance | `praxis.config.json` | No Praxis version and no resolved module list for Flow, so the same config cannot be tied to a release |
| A way to ask for more | Nothing | The context resolver and the architecture pages live in the Praxis repo and its wiki. `cli/package.json` ships `dist/` and `templates/` only |

**The agent guide that exists solves a different problem.** `docs/agent-guide.md` and `template-agent-guide.md` teach an agent to change Praxis’s templates from a Praxis checkout. The user’s agent is working in `my-app/` and needs to extend the output. `extending-generated-projects.md` is the right content, at 35 lines, in the wrong repository.

**The CLI cannot be driven by an agent (F12).** The builder needs a terminal. The two non-interactive routes are `--quick`, which produces F1, and `--config` with a JSON file the agent must write from the README example. There are no option flags, no published JSON Schema, no dry run and no machine-readable result. Several errors, such as “backend database is unsupported”, do not list the valid values.

**A comparable tool already ships this surface.** [Better-T-Stack’s agent workflows](https://better-t-stack.dev/docs/cli/agent-workflows) offer JSON create and add commands, schema introspection, a dry run, an MCP server and a Claude Code plugin. Praxis has the cleaner internal model for this, because the config is already a validated intent record. It lacks the surface.

**What closing the gap looks like**

1. Generate `AGENTS.md` from the resolved manifests: stack, directory map, commands, the anchors and what they mean, and the rules from `extending-generated-projects.md` for the chosen stack only.
2. Generate `ARCHITECTURE.md` per project from the same bundles the context resolver already maps, with paths rewritten to the generated repo.
3. Record `praxisVersion` and the resolved module list in `praxis.config.json`.
4. Add flags for every question, `--json` output, `praxiflow schema` and `--dry-run`. Wrap them in an MCP server and a plugin afterwards.

### Design reference

`DESIGN.md` documents one screen in production detail; it is not yet a design system an agent can carry to the second page. The heroes are the most distinctive thing in the product, and the reference stops at their edge.

**What ships.** 18 heroes for Next.js and Vite. Each is one React component of 638 to 1,208 lines with its CSS inside, up to 1.4 MB of pictures, and a `DESIGN.md` covering layers, copy, type, colour, layout and motion timings. All 18 handle reduced motion.

| Edge case | What happens today | What it costs |
| --- | --- | --- |
| The agent builds page two | The project’s `globals.css` is the generic starter: Inter, `#111827` on white. The hero’s fonts and accent live only inside its component and as prose in `DESIGN.md` | The second page looks like every other starter. The design reference ends where the user’s real work begins |
| The agent customises the hero | Heroes take props. All 18 have `sound`, and most have `brand`, `cta` or `accent`. `DESIGN.md` does not list them. The headline and copy are in the component body | The agent edits a 1,000-line WebGL file by hand instead of passing props |
| A starter project, no hero | `DESIGN.md` is a stub that asks the reader to define the palette and type scale. The README still says the selected template’s design specification is included | An agent is told a specification exists and finds a placeholder |
| Vue, Astro, Angular | Starter only, always | Three of five frameworks get no design reference |
| Sound | Heroes create an `AudioContext` and `sound` defaults to on | A landing page that plays UI sounds by default surprises visitors and owners |
| Fonts | Every hero imports from `fonts.googleapis.com` at runtime | Not offline, and a privacy question for EU sites |
| Other tools | The file is free-form Markdown | Google open-sourced a [DESIGN.md format](https://blog.google/innovation-and-ai/models-and-research/google-labs/stitch-design-md/) on 21 April 2026; a tokens section in that shape would make Praxis designs readable by other agents and design tools |

**Licensing (F15).** Every `template.json` downloads its pictures from `www.tobiadonadon.com`, and each `brief.txt` with pictures is a prompt pointing at the same host. The repo is MIT, and the site and film call the heroes original. I found no licence or attribution in the repo, and that site’s home page states only a copyright line. Before `main` is published: confirm the terms allow redistribution inside an MIT npm package and commercial use by your users, and add the notice they require. The same question applies in the other direction to 1.4.4, which is live with styles named after Airbnb, Apple, BMW, Bugatti and others.

**What closes the gap.** Emit design tokens with each hero: a Tailwind theme and CSS variables for its colours, type scale, radii and motion, applied to the starter components. Add a “Building the rest of the site” section to `DESIGN.md` with component rules, and list the hero’s props.

### Lifecycle

Praxis writes a project once and has no part in anything after that. For a scaffolder that is a clean boundary. For a foundation that agents keep building on, day two is where the promise is tested.

| ID | Severity | Situation | What happens today | Fix |
| --- | --- | --- | --- | --- |
| F22 | Medium | The user wants Redis, auth or a new Pro capability a week later | No `add` command. The agent writes it by hand, without the manifest’s wiring or order | `praxiflow add <module>` that applies one manifest to an existing project using the anchors already in place |
| F22 | Medium | The agent has edited the project for a month | Nothing detects that the code no longer matches `praxis.config.json` | `praxiflow doctor`: compare anchors, expected files and the config, and report drift |
| F21 | Medium | The user reruns the committed config, as the FAQ suggests | Run inside the project, it creates `my-app/my-app`. Run beside it, it stops with “destination already exists” | Support `--out` and an explicit regenerate-to-new-folder flow |
| F21 | Medium | A config is reused six months later | The file has no Praxis version. Many dependencies use ranges and no lockfile is written, so the result differs | Record the version; write a lockfile or pin exactly |
| F21 | Medium | A project was generated with `--no-install` | `installDependencies: false` is saved into the config, so a rerun never installs | Keep run-time flags out of the intent record |
| F21 | Medium | Praxis removes or renames a style | Configs naming one of the 40 old styles fail with “frontend UI style is unsupported”. `schemaVersion` did not change, and `generation-pipeline.md` still uses `ui.apple` as its example | Bump the schema when values are removed and print the nearest valid value |
| F22 | Medium | Praxis fixes a template bug such as F1 or F2 | Projects already generated never learn of it | A changelog keyed by module, and `doctor` flagging known-bad versions |

The `@praxis:` anchors make `add` cheap to build. They are already left in every generated server file and settings module, and today nothing uses them after day one.

### Team consistency

Because Praxis composes the architecture, it can be the one thing every teammate and every teammate’s agent shares. Within one Praxis version that holds exactly: the same config run twice gave byte-identical output, 34 of 34 files for a Flow project and 32 of 32 for a Pro project. The constant breaks at the edges of that sentence: across versions, across time, and once agents start editing.

| Situation | What happens today | Evidence | What makes it hold |
| --- | --- | --- | --- |
| Two teammates, same Praxis version, same config | Identical projects | Ran | Keep it: assert byte-identical output in CI |
| Teammates on different Praxis versions, for example a global install and `npx` | The same config can be accepted by one and rejected by the other. `ui.apple` is valid on 1.4.4 and “unsupported” on `main`. The config does not say which version wrote it | Ran | Record `praxisVersion`; warn on a mismatch; print `npx praxiflow@<version>` in the generated README |
| A team standard for every new service | `praxiflow orders-service --config team.json` works and renames the project | Ran | Allow partial presets and an `extends` key, so a team file sets the stack and each service sets only its name |
| A new teammate clones the repo | Praxis is not involved. They get the README and the config. Their agent starts with no instructions (F11), a blank `PORT` (F13) and, on Flow, no `.gitignore` (F3) | Ran | `AGENTS.md` and `ARCHITECTURE.md` in the repo, so the shared architecture is readable without Praxis |
| Each teammate’s agent extends the project | Nothing in the repo states the rules. Each agent infers them from the code it happens to read | Read | Rules in `AGENTS.md`, backed by lint and CI so they are enforced and not only written |
| Two teammates add the same capability on separate branches | No `add` command, so each wires it by hand. The result is a merge conflict in the server file and two patterns (F22) | Read | `praxiflow add`, so the second person gets the same wiring as the first |
| Months later the code has moved away from the config | `praxis.config.json` still says Redis; the code may no longer use it. Nothing reports the difference, so the constant becomes a stale label | Read | `praxiflow doctor` in CI: fail when config and code disagree |
| A reviewer asks what the agents changed relative to the foundation | No baseline to compare against | Read | `praxiflow diff`: regenerate to a temporary folder and compare. Determinism makes this cheap |
| Teammates’ machines differ | Node 20.10 crashes the CLI (F5). A missing `pdm` or `go` deletes the project (F6). pnpm is recorded in the config while Dockerfiles call npm (F19) | Ran | Check tools before composing; template the package manager everywhere |
| The project is generated inside an existing team repo | `git init` creates a nested repository inside the parent one | Ran | Detect a parent repository and skip `git init` |
| A Flow frontend and a Pro backend built by different people | Two projects with no shared contract. The Go output ships an OpenAPI file that nothing on the frontend reads | Read | Generate a typed client from the backend’s OpenAPI description |
| A teammate reruns a config written with `--no-install` | The saved file says `installDependencies: false`, so their run skips install too (F21) | Ran | Keep per-run flags out of the shared config |

**The team version of the promise.** For one developer, Praxis saves the first hour. For a team, the value is that nobody, human or agent, gets to choose the architecture again. That needs four things beyond what ships: a version pin in the config, the rules written into the repo, `add` so extensions stay uniform, and a `doctor` check in CI so drift is caught at review time. The first is a one-line change. The others are items 2 and 4 in the next-steps list.

### Trust

Praxis sells reliability, so a gap between a claim and the code costs more here than in an ordinary tool. Three areas carry that risk: the release, the supply chain, and statements that no longer match the code.

#### Release state (F4)

| Fact | Value |
| --- | --- |
| npm `latest` | 1.4.4, published 6 October 2026; 1.4.3 is the only other version on npm |
| Tags `cli-v1.4.3` and `cli-v1.4.4` | Commits `a3f52c7` and `2378596`, neither an ancestor of `main` |
| `main` | `cli/package.json` says 1.4.2, root says 1.4.1, last commit 22 November 2026 |
| What npm ships | 40 styles named after real brands; none of the 18 heroes |
| What the site, README and Flow film show | The 18 heroes |
| Next publish | Needs 1.4.5 or higher. The publish workflow fails if the tag and version differ, which protects against shipping 1.4.2 by accident |
| `RELEASING.md` | Describes publishing `@sidhxntt/praxiflow` to GitHub Packages with `GITHUB_TOKEN`. The workflow publishes `praxiflow` to npmjs with `NPM_TOKEN` |

#### Supply chain and security

- **Look-alike names are free to register.** The product is “Praxis Flow”, the package is `praxiflow` and the site is `praxissflow.netlify.app`. On npm, `praxisflow`, `praxis-flow` and `praxissflow` return 404, so anyone can claim them. A user who types the product name into `npx` would run a stranger’s code. Register them as redirects.
- **Secrets.** F3 is the security finding that matters most. Exposed keys in repositories are among the most reported failures of AI-built apps, and Praxis currently makes that easier.
- **Authentication.** F16. The self-hosted module is the place an agent will copy from, and it has no verification path.
- **Generated defaults.** Compose publishes the API port on all interfaces and gives PostgreSQL the password `app`. That is acceptable for local use and should be labelled as such in the file.
- **Package weight.** 12.6 MB packed and 33 MB unpacked across 1,458 files, fetched on every cold `npx`. The legacy branch-cloning code still ships in `dist/` although nothing calls it.
- **Positive.** Praxis’s own publish workflow pins actions by commit and runs the full check before publishing. Manifests are data, paths are confined, and the gallery binds to loopback.

#### Claims that differ from the code (F27)

| Where | Claim | Code |
| --- | --- | --- |
| Flow film | The architecture is written down so you and your agent both know what is there | No architecture file in the output (F11) |
| Pro film and site | 29 capabilities to compose | Three write nothing; three more need Kubernetes (F10) |
| Site FAQ | A working service with Docker Compose even with no capabilities | Django fails on its first query (F2) |
| Site FAQ and `engines` | Node.js 20 or newer | Crashes before 20.19 (F5) |
| Site feature copy | Express with email and jobs | Not offered for Express |
| `generation-pipeline.md` | A failed install leaves the composed project | It is deleted (F6) |
| `manifest-system.md` | Conflicts rejected, ambiguous anchors fail, tokens in paths, `backend` scope invalid in frontend projects | None enforced (F20) |
| `express-architecture.md` | Docker adds the selected database service | Cache only (F8) |
| `overview.md`, `terminology.md` | 40 UI styles | 18 on `main` |
| `testing.md` | Nine adapters; an `astro-ts` matrix example | Four React targets |
| Starter README | The selected template’s design specification is included | A stub |
| Root and CLI versions | 1.4.1 and 1.4.2 | npm is at 1.4.4 |

### User standpoint

People who build with AI agents report the problems Praxis is aimed at, and they describe the fix in nearly the words the films use. Praxis helps with the first hour of each problem. It does not yet help with the weeks after, which is where the reports say projects fail.

#### What builders report, and what Praxis does about it

| Reported problem | Evidence | Praxis today | What is missing |
| --- | --- | --- | --- |
| “It works, but I cannot safely change it” | The only pattern found in all 9 source groups of a [review of 202 public accounts](https://dev.to/davidoduk/why-vibe-coded-projects-break-2iol) from Reddit, Hacker News, GitHub and post-mortems | A known stack, a standard layout and a config that records the choices | A map in the repo, and a check that the code still matches it (F11, F22) |
| The agent forgets the architecture | 7 of 9 source groups in the same review. In an [Indie Hackers thread](https://www.indiehackers.com/post/how-do-you-prevent-ai-coding-assistants-from-forgetting-your-architecture-3bf7dadc5a) a builder sees drift after 30 to 60 minutes; the most recommended fix is a short architecture file in the repo root | Nothing. The generated repo has no such file | This is the cheapest high-value addition. Users already write this file by hand; Praxis knows its contents at generation time |
| “Almost right” code and falling trust | [Stack Overflow’s 2025 survey](https://stackoverflow.blog/2025/12/29/developers-remain-willing-but-reluctant-to-use-ai-the-2025-developer-survey-results-are-here/?cb=1) of 49,000+ developers: trust in AI accuracy fell to 29% from 40%, and 66% spend more time fixing almost-right code | A validated, repeatable base is the right answer to this | The default output has to run first time. F1 and F2 mean it does not |
| Security left out | [Veracode’s 2026 report](https://www.veracode.com/?p=31883): about 44% of AI code-generation tasks introduced a vulnerability, and the pass rate moved from 55% to 56% since the first report. Missing access rules and exposed secrets appear in 6 of 9 source groups of the review | Pro: hardened settings, non-root images, secret and image scanning in CI | Flow: no `.gitignore` (F3), thin auth (F16), no access-rule guidance for the Supabase option |
| Stalling before launch | 8 of 9 source groups: permissions, payments and deployment stop projects short | Pro’s operational wiring is aimed exactly here | Flow’s deployment output is wrong for three frameworks and for any database (F7, F8) |
| One fix breaks another | 7 of 9 source groups | Pro ships tests and CI | Flow ships neither (F23) |
| Every AI site looks the same | A recurring complaint in design and developer communities | 18 distinctive heroes | First screen only, React only, no tokens for the rest (design reference section) |

**Practitioner threads point the same way.** In a Hacker News thread on [keeping quality when vibe coding](https://news.ycombinator.com/item?id=50444380), the first recommendation is a strict `AGENTS.md` in which design decisions belong to the human and the agent may not add dependencies or interfaces. In [another thread](https://news.ycombinator.com/item?id=50438318), a commenter reports that agents let loose on a messy AI-built repo add to the mess, because they build on the patterns already there. In a [third](https://news.ycombinator.com/item?id=48859701), commenters note that agents carry existing patterns forward and can ignore rule files, so they pair rules with deterministic linting and compile-time checks.

Those three observations are Praxis’s thesis stated by its users: the starting structure decides what the agent does next, a written rule file is the first tool people reach for, and rules need mechanical checks behind them. Praxis supplies the first, not the second or third.

#### Two kinds of user

**Developers who direct agents.** They can read the output and want control and speed. Praxis fits them now. Their requests will be flags, pinned versions, an `add` command and a file their agent reads. They will also be the first to notice F1.

**Builders who never read the code.** This is the user the films describe. The CLI asks them to choose between Redis and Memcached, Clerk and Supabase, Railway and Render. They cannot judge those choices, and they cannot debug a Prisma error. For them the benefit has to arrive through the agent: a plugin or MCP server where the agent proposes a configuration from a plain description and explains each choice. In the same Stack Overflow survey nearly 72% of developers say prompting whole applications is not part of their professional work, so this group sits mostly outside the developer audience the site currently speaks to.

#### What the end user gets

| Promise | Delivered today |
| --- | --- |
| The same stack and structure every time | Yes |
| The agent starts from a structure, not a blank folder | Yes for the files; no instructions for the agent |
| A design that does not look AI-made | The first screen, on Next.js and Vite |
| Production wiring instead of guesses | Go: yes. Django: blocked by F2 |
| “You stay in control” and know what your AI is doing | Not yet. Nothing in the repo explains the system, and nothing checks it after day one |

The research supports the positioning. What users ask for is a persistent, in-repo source of truth and structure that pulls the agent back to the pattern. That is a description of what Praxis could generate and does not yet.

Source note: Reddit is blocked for me, both in search and in the browser, so no Reddit thread was read first-hand. Forum evidence comes from the Hacker News and Indie Hackers threads linked above and from the review, which includes Reddit among its sources. That review is a purposive sample and does not measure how often AI-built projects fail.

### What the foundation still needs

Two things in order: make the default output run, then give the agent something to read and a way to come back. The first is a short list of fixes. The second is what turns a scaffolder into the foundation the films describe.

#### Before the next release

- [ ] F1: make `prisma.config.ts` and the Prisma pin agree; generate the client on install
- [ ] F2: remove `CONN_MAX_AGE` where pooling is on
- [ ] F3: ship `.gitignore` for every project type under a name npm will pack
- [ ] F15: settle the hero licence and attribution
- [ ] F6: keep the project when install or `git init` fails
- [ ] F5: fix startup on Node 20.0 to 20.18, or raise the stated minimum
- [ ] F13: give `PORT` a value in `.env.example`
- [ ] F9: make `go mod tidy` the Go install step and the printed next step
- [ ] F7, F8: Dockerfiles for Vue, Astro and Angular; a database service in Compose
- [ ] F10: tie the six quiet capabilities to Kubernetes, or remove the three empty ones
- [ ] F4: publish `main` as 1.4.5, correct `RELEASING.md`, register the look-alike package names

* [ ] F29: move the five frontend pins to patched releases and audit generated output in CI

#### Then, in this order

1. **Test that generated projects run.** For each module, CI should generate, install, build and start the project against real services. F1 and F2 survived because no test does this. The whole matrix in this report ran in minutes on two cores. This is the work that makes “Praxis checks every choice” true.
2. **Write the map into the repo.** Generate `AGENTS.md` and `ARCHITECTURE.md` from the resolved manifests (F11). Praxis already holds this knowledge in `docs/` and `template-context.json`; it is delivered to the wrong repository.
3. **Let the agent drive.** Flags for every question, JSON output, a schema command and a dry run (F12), then an MCP server and a Claude Code plugin on top.
4. **Stay after day one.** `praxiflow add` and `praxiflow doctor` (F22), using the anchors already in the output.
5. **Make the design reference extend past the hero.** Tokens applied to the starter components, hero props documented, and a `DESIGN.md` in the open format.
6. **Give Flow the safety net Pro has.** One test, a lint config, CI and a dependency-update config in every project (F23, F25).
7. **Open a path for builders who do not read code.** Let the agent propose the configuration from a plain description and explain each choice.

Items 2 to 4 are where Praxis stops being a scaffolder. A deterministic generator that also writes the agent’s instructions, and can later check the project against them, is the product the films describe.

### Gaps in this analysis

A second pass over what the first one skipped found two more findings and leaves six areas reviewed only lightly. Read the report as strong on the generator, the default paths and the Go and Django baselines, and thin on the areas listed here.

#### Found in the second pass

| ID | Severity | What happens | Evidence | Fix |
| --- | --- | --- | --- | --- |
| F29 | High | Every Flow frontend starts with a critical advisory in its pinned framework. `npm audit` on fresh output: Next.js 1 critical (the `16.3.1` pin sits in a range with 19 advisories); Vite 1 critical; Vue 1 critical and 2 high; Astro 1 critical; Angular 3 critical and 3 high. The Express backends were clean. Praxis’s CI audits the CLI’s own dependencies and never the versions it writes into projects | Ran | Move the pins to patched releases; run `npm audit` on generated output in CI and fail on critical |
| F30 | Low | The project name is validated only after every question, and the destination is checked only at compose time. A name such as `my app`, or a folder that already exists, is rejected after the user has answered everything and picked a hero | Read | Validate the name and the destination at the first prompt |

#### Reviewed lightly or not at all

- **Each Pro capability’s code.** Go was built, vetted and tested, and Django was system-checked. No capability was exercised: no job was queued, no JWT issued, no OAuth flow run, no WebSocket opened. The 29 capabilities on two stacks have had no line-by-line security review.
- **Kubernetes and Terraform.** About 33 manifests and 21 Terraform files were sampled by eye. None was validated with `kubeconform`, `terraform validate` or a policy scanner.
- **Clerk, Supabase, Redis, Memcached and MongoDB paths.** They type-check. None ran against a live service, and the Supabase module was not checked for access-rule guidance beyond noting that none is generated.
- **Package managers.** Only npm installs were run. pnpm, Yarn and Bun workspaces for fullstack output are untested.
- **The heroes in a browser.** Performance, mobile layout, accessibility and server rendering were not measured. The CI matrix builds them; nothing here looked at them.
- **The website.** The questionnaire mirrors the CLI’s rules by hand, so it can drift from the schema, and it offers one deployment target where the CLI allows several. The two films add about 57 MB to `web/public` under file names that contain spaces.

#### Not attempted

- Windows and macOS runs, a real `docker compose up`, and Praxis’s own Vitest suite.
- The interactive prompts under a real terminal: cancelling mid-flow, the Angular reselect loop, an empty multiselect.
- Reddit first-hand, and competitors other than Better-T-Stack.

#### One positioning question

“Praxis Pro” reads as a paid tier, yet it is MIT-licensed and inside the same free CLI. A visitor may assume a price or a licence key that does not exist. Decide whether the name should say what it is, for example “Praxis Production”, or whether a paid tier is planned.

### Appendix: test results

| Test | Result |
| --- | --- |
| Flow configurations generated | 7,072 attempted; 5,316 composed; 1,756 rejected by validation rules, as intended |
| Flow rejections by rule | Angular with JavaScript 592; Vercel without a frontend 528; self-hosted auth without a database 528; Railway without a backend 72; Render without a backend 36 |
| Flow outputs with a `.gitignore` | 0 of 5,316 |
| Flow outputs whose compose file names a missing Dockerfile | 1,330 |
| Flow outputs with Docker and a database but no database service | 1,920 |
| Unresolved tokens, invalid JSON, duplicate env keys in Flow output | 0 |
| Pro capability sets generated | 2,242 on two stacks; 0 composition failures |
| Pro capabilities that change no file | 6 without Kubernetes; 3 in every configuration |
| Quick-mode project | Install passed; Next.js build passed; backend `tsc` passed; `prisma generate` and `prisma migrate dev` failed; server failed to start |
| Frontend starters | Vue, Astro, Angular and Vite installed and built |
| Express variants | Four installed; three TypeScript variants type-checked and the JavaScript one passed its syntax check. With `PORT=` the server listened on port 0 |
| Django, minimal set (recommended set: same check and same `makemigrations` failure) | Pinned dependencies installed; `manage.py check` passed; `pytest` passed on SQLite; `migrate` failed on PostgreSQL 16; passed after removing `CONN_MAX_AGE`; `makemigrations --check` failed |
| Django, all 29 capabilities | Pinned dependencies installed. Not run further |
| Go, minimal, recommended and all 29 capabilities | Printed next steps failed on the minimal set; after `go mod tidy`, build, vet and tests passed; `gofmt` clean |
| Go API against PostgreSQL 16 | `live`, `ready` and `startup` returned 200 |
| CLI without a terminal | `--quick` worked after a 2.5 second splash; the interactive builder exited with a TTY error |
| CLI on Node 20.10 and 20.18 | Crashed with `ERR_REQUIRE_ESM`; 20.19 worked |
| Install tool missing | Django with `pdm` absent: “spawn pdm ENOENT”, project deleted |
| Rerun from a committed config | Created a nested copy inside the project |
| Gallery | `POST /select` with a foreign `Origin` returned 204 and set the style |
| Published 1.4.4 tarball | 12.6 MB, 1,458 files, 40 styles; `.gitignore` absent; `database.postgres` and the Django `base.py` identical to `main` |
| Manifest scan | 215 patches, no unsafe replacement patterns; no dependency collisions between modules that can be selected together; no non-UTF-8 text files |

Unverified and worth a check on your side: the licence terms for the hero pictures, behaviour on Windows, a real `docker compose up` for each stack, and `terraform validate` for the three clouds.
