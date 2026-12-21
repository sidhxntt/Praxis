# Changelog

User-visible changes to the `praxiflow` package. Pull request numbers refer to [github.com/sidhxntt/Praxis](https://github.com/sidhxntt/Praxis/pulls?q=is%3Apr). [`docs/edge-case-status.md`](https://github.com/sidhxntt/Praxis/blob/main/docs/edge-case-status.md) maps each fix to the edge-case finding (F1 to F30) it closes.

## Unreleased

### Added

- Netlify as a deployment target: `--deploy netlify` (alone or with other targets), the builder, `praxiflow options`, the JSON Schema, `propose`, the MCP server and `praxiflow add deployment.netlify`. It writes `netlify.toml` at the repository root for Next.js (built by Netlify's OpenNext adapter, publish `.next`), Vite and Vue (`dist`, single-page fallback), Astro (`dist`) and Angular (`dist/app/browser`, single-page fallback), with `NODE_VERSION` 24. Netlify's own install runs from the lockfile (`PNPM_FLAGS`, `YARN_FLAGS`, `BUN_FLAGS` set to `--frozen-lockfile`; for npm a no-op install followed by `npm ci`), `NPM_VERSION` and `BUN_VERSION` pin npm and Bun, and a full-stack project sets `base = "frontend"`, so Netlify installs the workspace from the root lockfile and builds only the frontend. Like Vercel, Netlify needs a frontend: backend-only projects are refused.

## 1.4.5

1.4.4 was published from commits that never reached `main`. 1.4.5 is the first release cut from `main`, so it also carries the earlier `main` work that 1.4.4 lacked.

### Fixed

- Flow backends with PostgreSQL or MongoDB start: Prisma 6 with `url = env("DATABASE_URL")`, `prisma generate` on `postinstall`, and a first migration for PostgreSQL (#90).
- Django Pro no longer fails on its first database connection (`CONN_MAX_AGE` with psycopg pooling); its tests and CI now run on PostgreSQL (#94).
- Go Pro writes `go.sum` (`go mod tidy` is the install step and the printed next step), and its module path is derived from the project name (#94).
- Every Pro capability writes output. Autoscaling, high availability and cloud secrets add Kubernetes; edge protection, database resilience and disaster recovery add Terraform, which needs a cloud (#94).
- Docker works for every framework: Dockerfiles for Vue, Astro and Angular, a database service with a health check in Compose, no `Dockerfile.backend` in frontend-only projects, `public/` copied into images, and published ports bound to `127.0.0.1` (#89, #91).
- Full-stack Docker images build from the workspace root, where the lockfile and install policy live, and install with a frozen lockfile for npm, pnpm, Yarn 1 and Bun. A missing lockfile stops the build with the command that writes it (#114).
- Deployment files (`vercel.json`, Railway's `.railway/railway.ts`, `render.yaml`, Dockerfiles) use the chosen package manager. Railway and Render declare a managed PostgreSQL and apply migrations before each deploy (#89, #101).
- Full-stack Yarn 1 images install only their own workspace (for a Next.js + Express + PostgreSQL project, the backend image went from 1.61 GB to 768 MB and the frontend image from 1.34 GB to 955 MB). `vercel.json` and `render.yaml` install from the lockfile (`npm ci`, `install --frozen-lockfile`), and Railway installs npm projects with `npm ci`. In a full-stack project, Railway and Render build from the repository root, where the lockfile and install policy live, with commands filtered to the backend workspace and redeploys limited to `backend/` and the root install files; a Bun Render service gets `BUN_VERSION`, without which Render provides no Bun (#120).
- Yarn 1 full-stack projects catch a `yarn.lock` that misses a workspace's dependencies. Yarn 1's `--frozen-lockfile` compares only the root `package.json` with `yarn.lock`, so a dependency added to `backend/package.json` alone installed unpinned. Generated CI now runs `yarn check --integrity` after the install (the step runs only for Yarn), and each full-stack Yarn image stops before its install when a dependency of its workspace has no `yarn.lock` entry (#121).
- `PORT=` in `.env.example` no longer makes Express listen on a random port (#90).
- The CLI starts on Node.js 20.0 to 20.18 (#92).
- Without a terminal, the builder prints the non-interactive usage and exits with code 2 instead of crashing; `--quick`, `--config` and answer flags print plain text with no splash or colour codes (#92).
- A failed install or `git init` keeps the composed project and prints the command to finish. Missing tools are reported before anything is written. Inside an existing Git repository, `git init` is skipped (#92).
- Names are checked against every place they are written (npm, Docker Compose, Python packages, Kubernetes, Terraform), at the first prompt, with a suggested slug (#92).
- Running inside a generated project no longer nests a second project; use `--out` to regenerate (#92).
- The composer enforces its documented rules: dependency and script conflicts are errors, an ambiguous patch anchor fails, `$&` and `$$` are inserted literally, binary files are detected by content, executable bits are kept, and an unparsable `package.json` is an error (#91).
- Project folders are created with mode 755; Ctrl-C during composition removes the staging folder (#91, #92).
- shadcn/ui aliases resolve in Next.js and Vite projects, with one component tree (#95).
- Clerk answers 401, not 500, for a malformed bearer token (#100).
- Pro: object storage runs on Versity Gateway (the MinIO images could no longer be pulled); Django readiness answers 503 when a dependency is down; Go OpenTelemetry, metrics, realtime, SMTP authentication, feature flags and Kafka publishing work as generated; Django metrics are served at `/metrics` (#106).
- Pro Kubernetes: the Django image runs as uid 10001, so pods start under `runAsNonRoot`, along with fixes from Checkov and strict tflint across the Kubernetes manifests and the AWS, Azure and GCP Terraform (#112).
- The Go health check follows `HTTP_ADDRESS` instead of always probing port 8080 (#115).
- Pro images install only from the committed lockfile: the Django image copies `pdm.lock` and runs `pdm install --check`, the Go image builds with `-mod=readonly` from `go.sum` and no longer runs `go mod tidy`. Both stop with the command to run when the lockfile is missing; Django CI also installs with `pdm install --check`. `praxiflow doctor --fix` patches older projects (#118).
- Generated Pro CI no longer fails Checkov on its first push: each Pro project gets `.checkov.yaml` with the findings Praxis accepts for its modules, each with its reason, and the Checkov step uses it. Findings accepted for single resources are suppressed on those resources. `praxiflow doctor --fix` adds `.checkov.yaml` and the workflow setting to older projects (#118).
- Next.js projects ship `tsconfig.json`, `next-env.d.ts` and the agent blocks in the form Next.js 16.5 writes them, and `doctor`, `diff` and `add` do not report Next.js's own rewrites as drift (#110). Each frontend module now lists what its framework writes by itself (Vite's timestamped config, Vue's `tsconfig.tsbuildinfo`, Astro's `.astro/`, Angular's `.angular/`, Next.js's `.next/`), and those are not drift either (#119).
- The local gallery prints its URL, accepts a selection only with a per-session token from its own origin, and loads no fonts from Google (#92, #93).
- Hero sound is off by default in all 18 heroes; heroes were checked in a browser for console errors, accessibility, LCP and layout shift, and fixed where they failed (#93, #113).

### Added

- **Agent files in every project.** `AGENTS.md` (commands for the chosen package manager, the rules CI enforces, the `@praxis:` anchors, the extension rules for the stack, and "Changing the foundation" with the pinned `npx praxiflow@<version>` commands and the modules this project can add), `ARCHITECTURE.md` and a one-line `CLAUDE.md` (#102, #110).
- **Package manager pin.** The install root's `package.json` sets `packageManager` to an exact release (the installed tool's, or a default) and `engines.<manager>` to its major; npm projects get `.npmrc` with `engine-strict=true`, so npm, pnpm and Yarn 1 refuse to install with another major. Dockerfiles and CI use the same release, and `praxis.config.json` records it as `packageManagerVersion` (#120). Bun reads neither field, so a Bun project's root `package.json` gets a `preinstall` script that fails `bun install` with another Bun major than `engines.bun` (#121).
- **Provenance.** `praxis.config.json` records `$schema`, the `praxisVersion` that wrote it and the resolved `modules`. A version mismatch prints `npx praxiflow@<version>` for an identical result (#92, #102).
- **After day one.** `praxiflow add <module>` applies one more module with the wiring create would write; `praxiflow doctor` checks the project against `praxis.config.json` and against known defects in `module-changelog.json`; `praxiflow diff` shows what changed since generation; `praxiflow client <openapi> --out <dir>` writes a typed TypeScript client from an OpenAPI 3.0 or 3.1 file, without network access (#103).
- **Without prompts.** A flag for every builder question (`--type`, `--framework`, `--database`, `--pm`, `--stack`, `--capabilities`, `--cloud` and the rest), `--json` for one machine-readable result or error, `--dry-run`, `--out <dir>`, `--no-git`, `-v`/`--version`, and `--config=<file>` (#92, #105).
- **New commands.** `praxiflow options [--json]` lists every question, value, default and rule; `praxiflow schema` prints the JSON Schema of `praxis.config.json` (also shipped as `schema/praxis.config.schema.json`); `praxiflow propose "<description>"` proposes a configuration with a reason for each choice, using fixed keyword rules and no network (#105).
- **Team presets.** A configuration can `extends` other files, so a team file sets the stack and each service sets only its name (#105).
- **MCP server and Claude Code plugin.** `praxiflow mcp` serves `list_options`, `validate_config`, `propose_config`, `dry_run` and `create_project`, plus `add_module`, `doctor` and `diff` for an existing project. The plugin in the repository's `plugin/` folder wires it up with a skill (#105, #110).
- **Flow safety net.** Every Flow project ships a smoke test, ESLint, a GitHub Actions workflow (install, lint, test, build) and Dependabot. Pro projects gain Dependabot too (#94, #95).
- **Exact `doctor` and `diff` with any version.** Every project gets `praxis.fingerprints.json`, the SHA-256 of every file as Praxis wrote it, and `praxis.config.json` records its digest as `fingerprints`. `doctor` reports the project's edits, template changes since (upgrades) and real problems apart, whatever Praxis version runs it; `diff` lists only the project's changes, with template-only differences under `upgrades`; `add` keeps the fingerprints current (#119).
- **`praxiflow doctor --fix`.** Applies the module changelog's known fixes (F1, F2) to files still as Praxis wrote them, each whole or not at all; creates files newer templates write that the project never had (an Express backend's OpenAPI file and test from before #117), with their dependencies, never over an existing file; records fingerprints and migrates an older record. The way forward for projects from 1.4.4 and earlier. `--force` also changes edited files; without `--fix`, `doctor` lists what it would do. The MCP server adds a `doctor_fix` tool (#119).
- **`praxiflow doctor` in generated CI.** Every generated workflow, Flow and Pro, ends with a step that runs `doctor` with the recorded Praxis version. Until that version is on npm, the step prints a notice and passes (#110).
- **Design reference for every frontend.** `DESIGN.md` in the open DESIGN.md format (tokens in YAML front matter, the hero's props, rules for the rest of the site) and `theme.css` (CSS variables and a Tailwind v4 theme), for heroes and for the starter on all five frameworks. Hero fonts are self-hosted (#93).
- **OpenAPI for Pro.** The Go stack's `openapi/openapi.yaml` describes every route, each capability patches in its own operations, and a generated test fails when the file and gin's routes disagree. Django commits a drf-spectacular schema (`pdm run schema`) that CI checks with `pdm run schema-check`. READMEs and `AGENTS.md` give `npx praxiflow client <backend>/openapi/openapi.yaml --out frontend/src/api` (#111).
- **OpenAPI for Express.** Flow Express backends ship `openapi/openapi.yaml` (`backend/openapi/openapi.yaml` in a full-stack workspace) describing `/health` and every route the auth and cache modules add, and a generated `test/openapi.test` fails when the file and Express's routes disagree. The READMEs and `AGENTS.md` give the `praxiflow client` command, and `client` prints the description's own server URL (#117).
- **Full-stack link.** A root `dev` script runs both apps, the frontend gets an API URL and a typed `apiFetch`/`getHealth()` call (Next.js also a `/status` page), and the backend reads `CORS_ORIGIN` (#90).
- **Self-hosted auth.** A `requireAuth` middleware and a protected `GET /api/me`, email normalisation, a rate limit on register and login, and a startup check that `JWT_SECRET` is set and at least 32 characters (#90).
- `.gitignore` and `.gitattributes` (LF line endings) in every generated project (#91).
- A `NOTICE` in the package and in every project that includes hero pictures: the pictures are credited and their licence is flagged as not yet confirmed (#93).

### Changed

- **Breaking:** The 40 brand-named landing-page styles are gone. Next.js and Vite projects choose between the starter and 18 original heroes (`praxiflow options` lists them). A configuration that names a removed style fails and names the nearest hero (#70, #92).
- **Breaking:** `praxis.config.json` is now `schemaVersion` 3. Files with version 1 (Flow) or 2 (Pro) are still read. `installDependencies` and `initializeGit` are per-run choices (`--no-install`, `--no-git`) and are no longer saved; older files that carry them get a notice (#92).
- **Breaking:** Yarn means Yarn 1 (classic). With dependencies to install, generation reads `yarn --version` and stops on Yarn 2 or later with a way forward (#114).
- **Breaking:** Generated JavaScript projects need Node.js 22.12 or newer (Astro 22.23.4, Angular 22.22.3), the minimum of their pinned frameworks and Vitest. The CLI itself still runs on Node.js 20 (#95, #108).
- Every version a Flow template writes is exact, and each package manager gets its install policy (`overrides`, allowed build scripts) in the file it reads (#101).
- Generated CI installs with a frozen lockfile and fails with an annotation when the lockfile is not committed; actions are pinned to commit SHAs (#95, #101, #114).
- Docker Compose host ports for PostgreSQL and MongoDB can be moved with `POSTGRES_PORT` and `MONGO_PORT` (#101).
- The package is smaller: 12.9 MB packed instead of 14.8 MB, with hero fonts stored once and no source maps or type declarations in `dist/` (#113). The legacy branch-cloning code and its splash were removed (#92).

### Security

- Generated Flow frontends start without critical advisories: framework pins moved to patched releases (Next.js, Vite, Vue, Astro, Angular), and CI audits the generated output weekly (#95).
- `.env` files are kept out of Git by the generated `.gitignore` (#91); `.env.example` files carry no secrets, and local-development credentials in Compose are labelled (#94, #106).
- Pro security review with fixes: Go refresh-token replay, OAuth `state` injection, a required `SESSION_SECRET`, WebSocket origin checks, bounded request IDs and bodies, `/metrics` hidden behind nginx, and authorization that fails closed (#106).
- The CLI's own dependencies have no known critical advisory (#96, #107).
