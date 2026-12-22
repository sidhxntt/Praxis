# Testing and verification

Praxis tests the generator at several boundaries because a passing TypeScript build does not prove that generated applications are valid.

## Test layers

| Layer | Primary evidence | Protects |
| --- | --- | --- |
| CLI/parser | `cli/tests/cli/` | argument grammar, help, routing |
| Config/workflow | `cli/tests/config/`, `cli/tests/workflow/` | validation, migrations, question order, Pro closure |
| Composer | `cli/tests/composer/` | overlays, scopes, conflicts, tokens, atomic cleanup; one test per documented manifest rule (`rules.test.ts`); generated `.gitignore` checked with `git check-ignore` (`dotfiles.test.ts`) |
| Standard generation | `matrix`, `frameworks`, `generate`, `lifecycle` tests | supported standard combinations and runtime lifecycle |
| Deploy files | `deployment.test.ts`, `packageManagerPin.test.ts`, `netlify.test.ts` | each deploy file uses the chosen package manager, its pinned release and the frozen install; every generated `netlify.toml` (each framework, language, package manager, standalone and full-stack) validates against Netlify's published schema (`fixtures/netlify.schema.json`, see `NOTICE`) and publishes the directory its framework builds to |
| Pro generation | `pro*.test.ts` | stacks, capabilities, Compose, Kubernetes, Terraform, runtime contracts; images and CI that install only from `pdm.lock` or `go.sum`, and `.checkov.yaml` per capability set (`proLockfilesCheckov.test.ts`); what the first push of generated Pro CI to GitHub found: golangci-lint pinned, Trivy ignoring only unfixed findings, no pip in the Django runtime image, no unchecked `Close` in Go code, and `doctor --fix` for older projects (`proCiFirstPush.test.ts`) |
| API contracts | `proOpenapi.test.ts`, `expressOpenapi.test.ts` | each backend's `openapi/openapi.yaml` describes exactly the routes its server registers; Express variants (TypeScript and JavaScript, standalone and full-stack, every route-adding module) validated against the OpenAPI 3.1 JSON Schema; `praxiflow client` output type-checks |
| UI artifacts | `cli/tests/ui/` | catalog, the four React targets (Next.js and Vite, JavaScript and TypeScript), composition, design tokens and `DESIGN.md`, gallery server and browser, previews, visual structure |
| Complete UI matrix | `uiMatrix.test.ts`, `ui:matrix` | all 18 templates plus starter across every React target |
| Flow safety net | `flowSafety.test.ts` | lint, test, CI and Dependabot files in every Flow output; shadcn aliases; patched framework pins |
| Flow output | `cli/scripts/flow/verify.mjs`, `flow-output.yml` | `npm audit` on every generated starter and backend; install, lint, test and build of each |
| Generated runtime | `cli/scripts/runtime/verify.mjs`, `generated-runtime.yml` | every Flow module and both Pro stacks (minimal, recommended, all capabilities) installed, built, started against real services, probed over HTTP and tested; each Pro capability probed against its real service (`probes.mjs`); the Compose path; Windows and macOS smoke |
| Generated infrastructure | `cli/scripts/runtime/infra.mjs` | `kubeconform -strict` and Checkov on the Kubernetes manifests; `terraform fmt`, `init`, `validate`, tflint (warnings fail) and Checkov for AWS, Azure and GCP; Checkov over each whole project with its generated `.checkov.yaml`, as its CI runs it |
| Determinism | `cli/scripts/runtime/determinism.mjs`, `cli/tests/runtime/` | the same config twice gives byte-identical output |
| Heroes in a browser | `heroesBrowser.test.ts`, `heroes-browser.yml` | every hero built for `next-ts` and `vite-ts`, served and opened at desktop and phone size: no console errors, no serious or critical axe violations, LCP and CLS budgets, headline in the Next.js server HTML |
| Packaging | `package.test.ts` | npm tarball contains runtime templates, every project's `gitignore` and executable modes, and excludes authoring sources; packed-size budget; each font file once |
| Website | `npm run build:web`, `npm run web:options:check`, `cli/tests/cli/webQuestionnaire.test.ts` | production Next.js build; `web/lib/cli-options.json` equals `praxiflow options --json`; every questionnaire path gives a command the CLI accepts, and every choice it disables is one the CLI rejects |
| Documentation | `npm run docs:check` | resolvable links and renderable Wiki pages |

## Local release gate

From the repository root:

```bash
npm ci
npm run docs:check
npm run test:cli
npm run build:cli
npm run build:web
npm --workspace cli run ui:verify
npm audit --workspace cli --omit=dev --audit-level=critical
```

When a retained Git worktree exists beneath `.worktrees/`, run Vitest from the `cli` workspace or explicitly exclude the worktree. Running an unscoped root search can discover duplicate test modules.

## Flow output audit and checks

CI generates every Flow starter (each framework, TypeScript and JavaScript where offered), the Express backends with and without their optional modules, and a full-stack workspace. It runs `npm audit` on each and fails on a critical advisory; the same workflow runs weekly because advisories land on existing pins. A second job installs, lints, tests and builds each starter.

```bash
npm run build:cli
node cli/scripts/flow/verify.mjs                                   # audit only
node cli/scripts/flow/verify.mjs --target vue-ts --install --lint --test --build
```

`--audit-level` changes the failing severity, `--json FILE` writes the counts, and `--out DIR` keeps the generated projects.

## UI framework build matrix

CI builds 19 projects per target: one starter and all 18 templates. Targets are `next-js`, `next-ts`, `vite-js`, and `vite-ts`; Vue, Astro and Angular do not offer UI templates.

To reproduce one shard:

```bash
npm --workspace cli run ui:matrix -- --target vite-ts --install --build
```

The matrix validates generated source with the generated project's actual framework toolchain; it is stronger evidence than string assertions alone.

All 19 projects of a target are generated side by side in one temporary workspace, and their dependencies are installed once in that workspace's root, where each project finds them by normal module resolution. No project gets a `node_modules` link, because Turbopack refuses a symlinked `node_modules` outside its workspace root. The matrix therefore works with any `TMPDIR`, inside the repository or not.

## Heroes in a browser

`cli/tests/ui/heroesBrowser.test.ts` checks each of the 18 heroes the way a visitor gets it. For `next-ts` and `vite-ts` it generates every hero, installs once (as the matrix does), runs `npm run build`, serves the build with the framework's own server (`next start`, `vite preview`) and opens it in Chromium at 1440×900 and 390×844. Each page must:

- log no console error, uncaught exception or failed request;
- have no serious or critical [axe](https://github.com/dequelabs/axe-core) violation, checked with reduced motion so each hero is judged at rest rather than mid-fade;
- reach largest contentful paint within 4 s and keep cumulative layout shift at or under 0.1 on a first, cold load (web-font swap and hydration included);
- for Next.js, carry the hero's `<h1>` headline in the server-rendered HTML (the page loaded with JavaScript off) exactly as the hydrated page shows it.

LCP, cold and warm CLS, console errors and violations are written to a JSON report. The suite runs only when asked, because it builds 36 projects:

```bash
PRAXIS_HERO_BROWSER=next-ts,vite-ts npm --workspace cli exec -- vitest run tests/ui/heroesBrowser.test.ts
```

`PRAXIS_HERO_BROWSER_STYLES=ora,sayso` narrows the heroes, `PRAXIS_HERO_BROWSER_WORKSPACE` reuses a workspace that `ui:matrix -- --install --build --keep` left behind, and `PRAXIS_HERO_BROWSER_REPORT` sets the report path. `heroes-browser.yml` runs both targets on every pull request and uploads the reports; it is not a required check.

## Package size

`package.test.ts` packs the CLI with `npm pack --dry-run --json` and fails when the tarball exceeds 13.5 MB packed, 19 MB unpacked or 1,050 files (it was 14.8 MB, 20.3 MB and 1,144 files before hero fonts were stored once and `dist/` stopped shipping source maps and type declarations; it is 12.9 MB, 17.9 MB and 989 files now). It also fails when any WOFF2 file ships twice or `dist/` contains `.map` or `.d.ts` files. Raise a budget deliberately, in review, never to make a change fit.

## Generated runtime

`cli/scripts/runtime/verify.mjs` runs what a user runs. For each target it generates the project with the built CLI, writes `.env` from `.env.example`, installs, applies the database schema (Prisma `migrate deploy` or `db push`, golang-migrate, Django `migrate`), builds, runs the project's own tests and starts it. It then checks the result over HTTP: `/health`, the cache round trip, register, login and `/api/me`, CORS for full-stack workspaces, the Next.js `/status` page reaching the API, and `live`, `ready`, `startup` for Pro. Pro workers and schedulers must stay up for 15 seconds, and they keep running for the capability probes.

Targets cover every Flow module at least once (a test enforces this) and both Pro stacks at the minimal, recommended and all-capability profiles, plus `pro-go-capabilities` and `pro-django-capabilities`, which carry every capability with a probe except Kafka and search. Compose targets run `docker compose up --build --wait` on the generated file, with every port moved to a free loopback port, for one Flow project per database, a pnpm full-stack workspace (Angular, built from the workspace root), a Flow frontend, and each Pro stack. The generated images install with a frozen lockfile, so a target first writes the lockfile on the host, as generation's own install does: the package manager's lockfile for Flow, `go mod tidy` (`go.sum`) for Go and `pdm lock` for Django. In host mode, Go builds with `-mod=readonly` and Django checks `pdm lock --check` after `pdm install`.

### Capability probes

`cli/scripts/runtime/probes.mjs` gives each Pro capability a functional probe that runs against the real service behind it, on both stacks. What has an HTTP route is checked over HTTP; the rest runs through the project's own code: on Go, a small program per capability is written to `praxisprobe/<capability>/main.go` inside the generated module and calls its `internal/` packages; on Django, a script runs through `manage.py shell -c`.

| Capability | Go | Django |
| --- | --- | --- |
| `prometheus` | `/metrics` counts `GET /api/v1/health/live` by route | `/metrics` counts requests by method |
| `jwt-auth` | `internal/auth` issues a pair; `/api/v1/auth/me` accepts the access token and refuses none, a forged one and the refresh token; refresh rotates, a used or revoked refresh token gets 401 | a user obtains a pair from `/api/v1/auth/token/`; the API refuses a forged bearer and accepts the access token; a view requiring login, run with the project's `REST_FRAMEWORK` settings, accepts only the access token; refresh rotates, revoke blacklists |
| `feature-flags` | `flags.Configure` with `FEATURE_FLAGS`: on, off, unknown-uses-fallback, bad entry refused | Waffle flags for everyone on and off, unknown off |
| `object-storage` | `storage.Open`, put, get, compare, delete on the S3 gateway | `default_storage` save, read, presigned URL fetch, delete |
| `realtime` | a foreign `Origin` is refused; a second client in the room receives the first one's message | the same, through Channels and the Redis channel layer |
| `background-jobs` | `jobs.EnqueueExample` finished by the worker; an invalid payload is archived without retries | `example_task.delay()` returns its result from the Celery worker |
| `email-tasks` | `jobs.EnqueueEmail`; the worker sends it and the message arrives in Mailpit | `send_email_task.delay()`; the message arrives in Mailpit |
| `kafka` | `events.Publish`, then `events.Consume` sees the event | `publish_event`, then `consume_events` sees it |
| `search` | index a document with the `search.Open` client and find it | index and search through the `django_elasticsearch_dsl` connection |
| `scheduled-jobs` | the asynq scheduler registers `@every 5m` for the example task | celery beat persists the example entry in its schedule store |

The Django stack ships no route that requires a login (applications add their own), which is why its protected-route check builds that view in the probe. Pull requests run the probes in the `pro-*-recommended` and `pro-*-capabilities` targets; pushes to `main` and the nightly run add the all-capability targets, the only ones with Kafka and Elasticsearch. To reproduce one probe on a small machine, narrow a Pro target's capabilities:

```bash
node cli/scripts/runtime/verify.mjs --target pro-go-all --capabilities kafka
node cli/scripts/runtime/verify.mjs --target pro-django-capabilities
```

Services start with Docker on free loopback ports: PostgreSQL 16, MongoDB 8 as a single-node replica set, Redis, Memcached, and for the all-capability profile Elasticsearch, Redpanda, Mailpit and an S3 server (Mailpit and the S3 server also for the capability targets). If `PRAXIS_RUNTIME_<SERVICE>=host:port` is set, the script uses that service instead (`PRAXIS_RUNTIME_SMTP_HTTP` gives Mailpit's API address); CI does this for its PostgreSQL, Redis, Memcached, Mailpit and S3 gateway service containers.

```bash
npm run build:cli
node cli/scripts/runtime/verify.mjs --list                     # targets, tiers and CI groups
node cli/scripts/runtime/verify.mjs --target flow-express-ts-postgres,pro-go-minimal
node cli/scripts/runtime/verify.mjs --tier core --mode compose
```

`generated-runtime.yml` runs the `core` tier on every pull request, one job per group. Pushes to `main`, a nightly schedule and manual runs add the `extended` tier: the other full-stack frameworks, the all-capability Pro profiles, the pnpm workspace Compose run and the recommended-profile Compose runs. The same workflow validates infrastructure, checks determinism and smoke-tests a Flow starter and two Express backends (install, test, build) on Windows and macOS. None of its jobs is a required check.

## Generated infrastructure and determinism

```bash
node cli/scripts/runtime/infra.mjs --kubernetes                # needs kubectl (or kustomize), kubeconform and checkov
node cli/scripts/runtime/infra.mjs --terraform --cloud aws     # needs terraform, tflint and checkov
node cli/scripts/runtime/infra.mjs --stack express             # one stack: express, gin or django (default: all three)
node cli/scripts/runtime/determinism.mjs
```

The Kubernetes check renders `k8s/base` with Kustomize for each server stack (Gin, Django and Express), with Kubernetes alone and with every capability on each cloud; on Express that is every capability it composes today (redis-cache, disaster-recovery and what Terraform implies). It validates the rendered output and `k8s/tools` with `kubeconform -strict` against Kubernetes 1.33. Custom resources such as `ExternalSecret` are checked against the community CRD catalog; only the kinds in `SKIPPED_KINDS` would be skipped, and today that list is empty. Checkov then scans the rendered manifests and `k8s/tools`. The Terraform check runs `terraform fmt -check`, Checkov, `terraform init -backend=false`, `terraform validate` and tflint with each cloud's ruleset, for Terraform alone and for every capability, on Gin and on Express (the files are the same on every stack). tflint fails on errors and on warnings; the templates have none.

Checkov fails on any finding that `CHECKOV_ACCEPTED` in `cli/scripts/runtime/infra.mjs` does not list. That list is read from [`cli/src/generator/checkov-accepted.json`](../cli/src/generator/checkov-accepted.json), the file the generator writes each server project's `.checkov.yaml` from (Express, Django and Gin), so Praxis's check and the generated CI accept the same findings. Each accepted check carries its reason and a scope (every project, Kubernetes, or one cloud). Findings accepted only for named resources are not in that list: the templates suppress them on the resource itself (`checkov.io/skipN` annotations on the workloads, `#checkov:skip` comments in Terraform), with the same reasons, and `proLockfilesCheckov.test.ts` checks that the templates carry exactly the suppressions the file lists. In short: image digests, pull policy and the `latest` placeholder tag are release-time settings; third-party images keep their own user IDs; the data stores need a writable root; applications read secrets from environment variables; only the API has a NetworkPolicy; workers and the scheduler serve no probes. On the cloud side: flow, access and query logs, customer-managed keys, private endpoints and private control planes, secret rotation, and Premium-only registry features are left to the team's landing zone. Findings fixed in the templates instead: numeric non-root users for the Praxis images (the Django image now runs as uid 10001, which Kubernetes needs to verify `runAsNonRoot`), resources and security contexts on init containers and tool Jobs, no service account tokens in pods that do not call the API, a liveness probe for the blackbox exporter, the tool Jobs' namespace, no egress from the AWS database and cache security groups and a locked-down default security group, aborted multipart uploads expiring, Log4j rules in the AWS WAF and Cloud Armor, Cloud SQL encrypted-only connections and connection logging, no client certificates on GKE, and no anonymous blob access on Azure storage.

After those scans, each generated project is scanned whole with its own `.checkov.yaml`, as its CI's `checkov-action` step runs it: every framework (Dockerfile, workflows, OpenAPI, secrets, the raw and the Kustomize-rendered manifests, Terraform), with no failed check allowed. That scan accepts a few findings the narrower scans never see: the Dockerfile has no `HEALTHCHECK` (one image runs the API, worker and scheduler), the OpenAPI file has no global security requirement (the health probes are public), the raw base manifests leave the namespace to Kustomize, and `docker-compose.yml`, which holds the labelled local credentials, is skipped (only the secret scan reads it). Without `.checkov.yaml`, every Pro project's CI failed that step, Kubernetes and Terraform or not.

```bash
pipx install checkov==3.4.15                                   # CHECKOV_VERSION in infra.mjs
node cli/scripts/runtime/infra.mjs --kubernetes --terraform    # --no-checkov or --no-tflint to skip one
```

The determinism check generates each configuration twice, in separate processes with different directories, time zones and locales, and compares every file's path, bytes and executable bit.

## Full composition matrix

`cli/scripts/compose-matrix.mjs` composes, with the built CLI, every standard configuration with the starter UI (14,144 attempted, every subset of the five deployment targets; the invalid ones must be rejected by validation, not by the composer), every UI template on every React target, and a broad Pro set on both stacks: each capability alone, every pair, each capability with Terraform on all three clouds, all capabilities, and a seeded random sample. Each output is checked for a `.gitignore` that covers `.env`, a `.gitattributes`, valid `package.json` files, no unresolved tokens, no `Dockerfile.backend` in a frontend-only project and an executable `manage.py`.

```bash
npm --workspace cli run build
node cli/scripts/compose-matrix.mjs            # add --pro-random 600 for a larger Pro sample
```

It exits non-zero on any failure. Run it after changing the composer or a manifest's patches, packages or environment keys.

## Pro evidence

The Pro suite checks:

- minimal, recommended, and maximal capability sets for both stacks;
- capability implication and absence contracts;
- Compose service wiring and health dependencies;
- Kubernetes topology and capability-conditioned resources;
- Terraform formatting/validation and cloud-specific resources;
- generated Django and Go lifecycle/toolchain checks where available;
- unresolved marker/token absence.

Run the focused suite with:

```bash
npm --workspace cli run test:pro
```

## Documentation evidence

`docs:check` scans repository Markdown links and renders every managed page into a temporary Wiki directory. A successful render proves page mapping and link rewriting execute; it does not prove the prose matches code. Reviewers must compare architecture claims with the authoritative source maps on each page.

## Change-to-test map

| Change | Minimum focused checks before full gate |
| --- | --- |
| Parser/help | CLI command/help tests |
| Schema/resolver | config tests plus standard and/or Pro matrix |
| Composer | composer tests and affected generated-project tests |
| One standard module | affected matrix configuration and lifecycle test |
| Pro capability | capability, Compose, Kubernetes/Terraform tests as applicable; both stacks |
| UI template | `ui:add`, `ui:images`, `ui:previews`, `ui:gallery`, `ui:verify`, affected target build, UI quality tests |
| Package contents | package test and `npm pack --dry-run` |
| Wiki/docs | `docs:check` and representative rendered-page inspection |

