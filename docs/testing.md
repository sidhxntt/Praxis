# Testing and verification

Praxis tests the generator at several boundaries because a passing TypeScript build does not prove that generated applications are valid.

## Test layers

| Layer | Primary evidence | Protects |
| --- | --- | --- |
| CLI/parser | `cli/tests/cli/` | argument grammar, help, routing |
| Config/workflow | `cli/tests/config/`, `cli/tests/workflow/` | validation, normalisation of versions 1 to 3, question order, capability closure |
| Composer | `cli/tests/composer/` | overlays, scopes, conflicts, tokens, atomic cleanup; one test per documented manifest rule (`rules.test.ts`); generated `.gitignore` checked with `git check-ignore` (`dotfiles.test.ts`) |
| Standard generation | `matrix`, `frameworks`, `generate`, `lifecycle` tests | supported standard combinations and runtime lifecycle |
| Deploy files | `deployment.test.ts`, `packageManagerPin.test.ts`, `netlify.test.ts` | each deploy file uses the chosen package manager, its pinned release and the frozen install; every generated `netlify.toml` (each framework, language, package manager, standalone and full-stack) validates against Netlify's published schema (`fixtures/netlify.schema.json`, see `NOTICE`) and publishes the directory its framework builds to |
| Django, Gin and capability generation | `pro*.test.ts` (named after the 1.x module family) | stacks, capabilities, Compose, Kubernetes, Terraform, runtime contracts; images and CI that install only from `pdm.lock` or `go.sum`, and `.checkov.yaml` per capability set (`proLockfilesCheckov.test.ts`); what the first push of generated Django and Gin CI to GitHub found: golangci-lint pinned, Trivy ignoring only unfixed findings, no pip in the Django runtime image, no unchecked `Close` in Go code, and `doctor --fix` for older projects (`proCiFirstPush.test.ts`) |
| API contracts | `proOpenapi.test.ts`, `expressOpenapi.test.ts` | each backend's `openapi/openapi.yaml` describes exactly the routes its server registers; Express variants (TypeScript and JavaScript, standalone and full-stack, every route-adding module) validated against the OpenAPI 3.1 JSON Schema; `praxiflow client` output type-checks |
| UI artifacts | `cli/tests/ui/` | catalog, every target a landing-page template ships for (`hero-targets.mjs`), each template's generated files, media lock, weight budgets, CSS scope and class names (`heroCore.test.ts`), each template mounted, scrolled and destroyed on a foreign page (`templatePage.test.ts`), a project's media script, `.gitignore` and `doctor` (`fetchMedia.test.ts`), composition, design tokens and `DESIGN.md`, gallery server and browser, previews |
| Complete UI matrix | `uiMatrix.test.ts`, `ui:matrix` | every template plus the starter across all nine targets |
| Frontend and Express safety net | `flowSafety.test.ts` | lint, test, CI and Dependabot files in every frontend and Express output; shadcn aliases; patched framework pins |
| Frontend and Express output | `cli/scripts/flow/verify.mjs`, `flow-output.yml` | `npm audit` on every generated starter and backend; install, lint, test and build of each |
| Generated runtime | `cli/scripts/runtime/verify.mjs`, `generated-runtime.yml` | every frontend and Express module, and Express, Django and Gin at the minimal, recommended and all-capability profiles, installed, built, started against real services, probed over HTTP and tested; each capability's spec run against its real services (`capabilities/specs`, `capabilities/runner.mjs`); the Compose path; Windows and macOS smoke |
| Generated infrastructure | `cli/scripts/runtime/infra.mjs` | `kubeconform -strict` and Checkov on the Kubernetes manifests; `terraform fmt`, `init`, `validate`, `test` with mocked providers, tflint (warnings fail) and Checkov for AWS, Azure and GCP; Checkov over each whole project with its generated `.checkov.yaml`, as its CI runs it |
| Determinism | `cli/scripts/runtime/determinism.mjs`, `cli/tests/runtime/` | the same config twice gives byte-identical output |
| Templates in a browser | `heroesBrowser.test.ts`, `heroes-browser.yml` | every landing-page template built for `next-ts` and `vite-ts`, served and opened at desktop and phone size: no console errors, no serious or critical axe violations, LCP and CLS budgets, no sideways scroll, headline in the server HTML, lint and tests of the project |
| The local pages in a browser | `galleryBrowser.test.ts`, `cli/tests/view/browser.test.ts`, the `local-pages` job of `heroes-browser.yml` | the template gallery and `praxiflow view` as they ship: every section in light and dark without a console error or an axe violation, phone width, keyboard focus, a verify run, another project, a selection sent to the terminal |
| One template on every target | `ui:hero -- verify <id>` | one template built for all nine targets, compared with the finished page at five scroll stops and two sizes (at most 1% of pixels may differ), with the same browser checks ([Porting a template](hero-porting.md)) |
| Packaging | `package.test.ts` | npm tarball contains runtime templates, every project's `gitignore` and executable modes, and excludes authoring sources; packed-size budget; each font file once |
| Website | `npm run build:web`, `npm run web:options:check`, `cli/tests/cli/webQuestionnaire.test.ts` | production Next.js build; `web/lib/cli-options.json` equals `praxiflow options --json`; every questionnaire path gives a 2.0 command the CLI accepts with the same choices and no deprecation notice, a representative set (serverless, full-stack Django and Gin) also through the built CLI's `--dry-run --json`, and every choice it disables is one the CLI rejects |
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

Before pinning or bumping an npm package in a template, check that npm does not mark the pinned version as deprecated. `node cli/scripts/deprecated-npm.mjs` asks the registry about every exact pin in the template manifests and `package.json` files, lists the deprecated ones with the files that pin them, and exits 1 if there is one (`--json` prints the same as JSON). It needs the network, so it is a manual check and not part of `npm test`.

When a retained Git worktree exists beneath `.worktrees/`, run Vitest from the `cli` workspace or explicitly exclude the worktree. Running an unscoped root search can discover duplicate test modules.

## Frontend and Express output audit and checks

CI generates every frontend starter (each framework, TypeScript and JavaScript where offered), the Express backends with and without their optional modules, and a full-stack workspace. It runs `npm audit` on each and fails on a critical advisory; the same workflow runs weekly because advisories land on existing pins. A second job installs, lints, tests and builds each starter.

```bash
npm run build:cli
node cli/scripts/flow/verify.mjs                                   # audit only
node cli/scripts/flow/verify.mjs --target vue-ts --install --lint --test --build
```

`--audit-level` changes the failing severity, `--json FILE` writes the counts, and `--out DIR` keeps the generated projects.

## UI framework build matrix

CI builds the starter and every template for each target. The targets are the nine every template ships for: `next-js`, `next-ts`, `vite-js`, `vite-ts`, `vue-js`, `vue-ts`, `astro-js`, `astro-ts` and `angular-ts` (each project's `npm run build` includes its type check: `vue-tsc` on Vue TypeScript, `astro check` on Astro, the Angular compiler). One template on all nine: `ui:matrix -- --hero <id> --target all --install --build`.

To reproduce one shard:

```bash
npm --workspace cli run ui:matrix -- --target vite-ts --install --build
```

The matrix validates generated source with the generated project's actual framework toolchain; it is stronger evidence than string assertions alone.

All projects of a target are generated side by side in one temporary workspace, and their dependencies are installed once in that workspace's root, where each project finds them by normal module resolution. No project gets a `node_modules` link, because Turbopack refuses a symlinked `node_modules` outside its workspace root. The matrix therefore works with any `TMPDIR`, inside the repository or not.

## Landing-page templates in a browser

`npm --workspace cli run ui:hero -- verify <id>` builds one template for all nine targets and, for each at 1440×900 and 390×844:

- compares it with the finished page's screenshots (`templates/ui.<id>/baselines/`) at five scroll stops, film loaded and settled: a pixel differs when a channel is off by more than 40/255, and at most **1%** may differ at any stop;
- fails on a console error or failed request, a serious or critical [axe](https://github.com/dequelabs/axe-core) violation (checked with reduced motion, where the whole page is visible and still), LCP over 4 s, CLS over 0.1, sideways scroll, a page without an `<h1>`, and on Next.js and Astro a server-rendered headline that differs from the hydrated one;
- runs the project's own `lint` and `test`.

`diff` and `check` do half of it each, `--targets vue-ts,astro-ts` narrows the targets, `--workspace DIR` builds once and repeats the checks (a target whose sources changed is built again), and `--report DIR` chooses where `report.json`, the screenshots and red-on-grey diff pictures go. [Porting a template](hero-porting.md) explains the baselines.

`cli/tests/ui/heroesBrowser.test.ts` runs the same checks for every template on the targets you name, without the comparison; `heroes-browser.yml` runs it for `next-ts` and `vite-ts` on every pull request that changes more than documentation, `plugin/`, `eval/` or `web/`, and is not a required check:

```bash
PRAXIS_HERO_BROWSER=next-ts,vite-ts npm --workspace cli exec -- vitest run tests/ui/heroesBrowser.test.ts
```

`PRAXIS_HERO_BROWSER_STYLES=omni` narrows the templates and `PRAXIS_HERO_BROWSER_REPORT` sets the report path.

`cli/tests/ui/templatePage.test.ts` (in the normal suite; `ui:page -- <id>`) mounts each core on a page that has its own header, footer and loud styles. It fails when the template changes anything outside its root, does not land its links, loads less than its whole film or a file its lock does not name, shows a broken picture or an empty canvas over its stills when only the packaged stills are there, or leaves a listener, an animation frame or a change behind after `destroy`.

No test uses the network for media: builds, previews and tests read `web/public/templates-media/` through `PRAXIS_MEDIA_BASE`.

## Package size

`package.test.ts` packs the CLI with `npm pack --dry-run --json` and fails when the tarball exceeds 8.26 MB packed, 15.71 MB unpacked or 1,720 files (the test says what they were measured from). The landing-page templates' films are not in it, only their stills. It also fails when any WOFF2 file ships twice or `dist/` contains `.map` or `.d.ts` files. Raise a budget deliberately, in review, never to make a change fit.

## Generated runtime

`cli/scripts/runtime/verify.mjs` runs what a user runs. For each target it generates the project with the built CLI, writes `.env` from `.env.example`, installs, applies the database schema (Prisma `migrate deploy` or `db push`, golang-migrate, Django `migrate`), builds, runs the project's own tests and starts it. It then checks the result over HTTP: `/health`, the cache round trip, register, login and `/api/me`, CORS for full-stack workspaces, the Next.js `/status` page reaching the API, and `live`, `ready`, `startup` on every server stack. Workers and schedulers must stay up for 15 seconds, and they keep running for the capability probes.

Targets cover every frontend and Express module at least once (a test enforces this) and Django and Gin at the minimal, recommended and all-capability profiles, plus `pro-go-capabilities` and `pro-django-capabilities`, which carry every capability with a probe except Kafka and search. Compose targets run `docker compose up --build --wait` on the generated file, with every port moved to a free loopback port, for an Express project, a pnpm full-stack workspace (Angular, built from the workspace root), a frontend, and Django and Gin. The generated images install with a frozen lockfile, so a target first writes the lockfile on the host, as generation's own install does: the package manager's lockfile for the Node parts, `go mod tidy` (`go.sum`) for Go and `pdm lock` for Django. In host mode, Go builds with `-mod=readonly` and Django checks `pdm lock --check` after `pdm install`.

### Capability specs

Each of the 29 capabilities has one language-neutral behavioural spec, `cli/scripts/runtime/capabilities/specs/<capability>.json` (spec section 7.2; the format is in [`cli/scripts/runtime/capabilities/README.md`](../cli/scripts/runtime/capabilities/README.md)). A spec names the services the capability needs, the environment it requires (the same variable names on every stack, each listed in the generated `.env.example`) and an ordered list of probes. The same file runs against Express, Django and Gin; per-stack values keep Django and Gin on their 1.x paths beside the shared `/api/v1` conventions, and behaviour a stack does not have yet is marked pending there with the reason, never left out. A capability is done on a stack only when its spec passes there.

What has an HTTP route is checked over HTTP. Where HTTP cannot reach a behaviour, a program probe runs the project's own code and prints `PRAXIS_PROBE <json>`: on Gin, a small Go program written to `praxisprobe/<program>/main.go` inside the generated module, calling its `internal/` packages; on Django, a script run through `manage.py shell -c`; on Express, a TypeScript file written to `praxisprobe/<program>.ts` and run with the project's `tsx`, importing its `src/` code (`stacks/express.mjs`). The harness runs the specs through `capabilities/runner.mjs` in three contexts:

| Context | Capabilities | How |
| --- | --- | --- |
| host | jwt-auth, social-auth, fine-grained-auth, redis-cache, background-jobs, scheduled-jobs, email-tasks, object-storage, search, realtime, kafka, feature-flags, seed-data, sentry, prometheus, compliance-audit | the API, worker and scheduler run on the host against harness services; HTTP, program, WebSocket, structured-log, SQL and command probes; a service can be stopped and started |
| compose | nginx, opentelemetry, elk, synthetic-monitoring, load-testing | the project's own `docker-compose.yml`; probes call published service ports, read a service's log or run a tool service |
| static | kubernetes, terraform, autoscaling, high-availability, cloud-secrets, edge-protection, database-resilience, disaster-recovery | content assertions on the generated files, and `infra.mjs`'s checks (kubeconform, Checkov, `terraform validate`, tflint); `infra.mjs --specs` runs them on the all-capability project of each stack and cloud, beside the tools they need |

What each spec proves, in short:

| Capability | Probes |
| --- | --- |
| `jwt-auth` | a token is issued (Express and Gin: register, a duplicate refused, a password over bcrypt's 72 bytes refused with 422, login, a wrong password refused; Django: a user created, then the token endpoint, a wrong password refused); the protected route refuses no token (with the error envelope), a malformed or forged one, the real token with its signature replaced, and a refresh token, and accepts the access token; refresh rotates once and the reused refresh token is refused; revoke works and the revoked token is refused. Nothing is pending on any stack |
| `social-auth` | starting a GitHub sign-in redirects to GitHub with the client ID and a server-generated state, ignoring a caller-supplied one; a callback without the state cookie is refused |
| `fine-grained-auth` | the guarded route refuses anonymous and unauthorised subjects and admits the allowed one (Gin: the Casbin `/api/v1/admin` route; Django: `HasScopedPermission` on a view that declares a model permission) |
| `redis-cache` | ready with Redis, 503 while it is stopped (live stays 200), ready again once it is back |
| `background-jobs`, `scheduled-jobs`, `email-tasks` | the worker runs the example job (Gin also archives an invalid one); the scheduler holds the every-five-minutes entry; a queued email arrives in Mailpit |
| `object-storage`, `search`, `kafka`, `feature-flags` | put, read back and delete an object (Django also through a presigned URL); index a document and find it; publish an event and consume it; flags evaluate as configured |
| `realtime` | a foreign origin is refused; a second client receives the first one's message |
| `seed-data` | the seed command populates the database, and a second run duplicates nothing |
| `sentry` | a failing handler, called with a bearer token and a cookie, reaches a fake DSN receiver (a harness container that records envelopes) without either |
| `prometheus` | the metrics endpoint counts the requests served |
| `compliance-audit` | a POST writes one audit event to the structured log that satisfies the project's `ops/compliance/audit-event.schema.json` |
| `opentelemetry` | a request produces a span the project's collector records (its debug exporter turned to detailed for the run) |
| `elk` | a log line for a unique path reaches Elasticsearch through Filebeat and Logstash |
| `nginx` | nginx answers its health check; the API's readiness answers through it with the security headers and no version; a caller's `X-Request-ID` reaches the API through it and comes back; `/metrics` is not served |
| `synthetic-monitoring` | the blackbox check `ops/prometheus/prometheus.yml` configures passes, and Prometheus scrapes it as up |
| `load-testing` | a short smoke run of the project's load-test service (k6 on Gin and Express, Locust on Django) exits 0 |
| infrastructure | the manifests or Terraform the capability adds are there with the settings it promises, and pass kubeconform or `terraform validate` (Kubernetes and Terraform also Checkov and tflint) |

The `core` tier runs the host specs that need no Kafka or Elasticsearch in the `pro-*-capabilities` targets; pushes to `main` and the nightly run, which use the `extended` tier, add the all-capability targets (Kafka and search) and the `compose-pro-*-operations` and `compose-express-operations` targets (the compose specs; only the API and the services those specs name are started; the Express target carries the compose-spec capabilities Express composes, `EXPRESS_COMPOSE_CAPABILITIES` in `targets.mjs`). The harness prints a table of every spec it ran, with the stack, target, result and passed, failed and pending probes, and writes it under `capabilities` in `--json`. `node cli/scripts/runtime/capabilities/runner.mjs --status` lists, per capability and stack, whether this build generates it or why it is pending. To reproduce one spec on a small machine, narrow the capabilities of a Django or Gin target or of the Express operations target:

```bash
node cli/scripts/runtime/verify.mjs --target pro-go-all --capabilities kafka
node cli/scripts/runtime/verify.mjs --target pro-django-capabilities
node cli/scripts/runtime/verify.mjs --target compose-pro-go-operations --capabilities nginx
node cli/scripts/runtime/verify.mjs --target express-observability --capabilities sentry        # Express: sentry, prometheus, compliance-audit
node cli/scripts/runtime/verify.mjs --target compose-express-observability --capabilities elk   # Express: opentelemetry, elk
node cli/scripts/runtime/verify.mjs --target compose-express-operations --capabilities load-testing
node cli/scripts/runtime/infra.mjs --specs --stack gin --cloud aws      # the static specs
```

Express capabilities have Express targets: `flow-express-auth-capabilities` (JWT, social sign-in and fine-grained permissions, in the `core` tier), `flow-express-social` (social sign-in without JWT) and `flow-express-fine-grained`, and `compose-flow-express-auth`, which runs the same host specs against the project's own Compose stack in production mode (a target's `hostSpecsInCompose`), with SQL probes against its PostgreSQL service.

`compose-express-all` generates one Express project with all 29 capabilities (JWT with social sign-in and fine-grained permissions, Kubernetes and Terraform on AWS), brings up its whole Compose stack and runs every host spec Compose can serve (all but sentry, whose fake receiver is a harness service, and compliance-audit, whose probe reads the API's log on the host) and every compose spec against it.

On Express, the extended tier has one host target per integration capability (`express-object-storage`, `express-search`, `express-realtime`, `express-kafka`, `express-feature-flags`), `express-integrations` with all five, and `compose-express-integrations`, which brings up the project's own Compose stack (Versity Gateway, Elasticsearch, Redpanda with `kafka-init`, Redis) and runs the same specs against its published ports. The Express program probes are TypeScript files the harness writes to `praxisprobe/` in the generated project, run with `node --import tsx/esm`.

`praxiflow verify` reads the same specs (bundled into the package as `dist/capability-specs.json`): its runtime phase runs each recorded capability's HTTP probes against the Compose stack, stops and starts Compose services where a spec does, and reports the rest (programs, logs, SQL, WebSockets, tools) as run only by the harness, with the probes that depend on them: those that read a value they would have saved, or name them in `after`.

Services start with Docker on free loopback ports: PostgreSQL 16, MongoDB 8 as a single-node replica set, Redis, Memcached, and what the capability specs name: Elasticsearch and Redpanda for the all-capability profile, Mailpit, an S3 server and the fake Sentry DSN receiver also for the capability targets. Set `PRAXIS_RUNTIME_LABEL=<name>` to prefix the containers and Compose projects the harness creates. If `PRAXIS_RUNTIME_<SERVICE>=host:port` is set, the script uses that service instead (`PRAXIS_RUNTIME_SMTP_HTTP` gives Mailpit's API address); CI does this for its PostgreSQL, Redis, Memcached, Mailpit and S3 gateway service containers. An external service is never stopped or reset unless `PRAXIS_RUNTIME_<SERVICE>_CONTAINER=<id>` names its disposable container: CI passes the Redis service container's id, so the redis-cache spec can stop and start Redis and the harness flushes it before each target (a fresh local container per target gives the same clean state; without the flush one target's rate-limit counters made the next target's register calls answer 429).

```bash
npm run build:cli
node cli/scripts/runtime/verify.mjs --list                     # targets, tiers and CI groups
node cli/scripts/runtime/verify.mjs --target flow-express-ts-postgres,pro-go-minimal
node cli/scripts/runtime/verify.mjs --tier core --mode compose
```

`generated-runtime.yml` does not run on pull requests (an `extended` run is 63 jobs). Pushes to `main` that change more than documentation, a nightly schedule and manual runs run the `extended` tier, one job per group; `gh workflow run generated-runtime.yml --ref <branch> -f tier=core` runs the smaller `core` tier on a branch before merging a risky change. The `extended` tier adds to the core set the other full-stack frameworks, the all-capability Django and Gin profiles, the pnpm workspace Compose run and the recommended-profile Compose runs. The same workflow validates infrastructure, checks determinism and smoke-tests a frontend starter and two Express backends (install, test, build) on Windows and macOS. None of its jobs is a required check. `flow-output.yml` and `heroes-browser.yml` skip pull requests and pushes that change only Markdown, `docs/`, `plugin/`, `eval/` or `web/`; the required checks (`ci.yml`, `ui-matrix.yml`) run on every pull request.

## Generated infrastructure and determinism

```bash
node cli/scripts/runtime/infra.mjs --kubernetes                # needs kubectl (or kustomize), kubeconform and checkov
node cli/scripts/runtime/infra.mjs --terraform --cloud aws     # needs terraform, tflint and checkov
node cli/scripts/runtime/infra.mjs --stack express             # one stack: express, gin or django (default: all three)
node cli/scripts/runtime/determinism.mjs
```

The Kubernetes check renders `k8s/base` with Kustomize for each server stack (Gin, Django and Express), with Kubernetes alone and with every capability on each cloud; on Express that is all 29 capabilities (JWT with social sign-in and fine-grained permissions, every capability in `EXPRESS_ALL`, and what Terraform implies). It validates the rendered output and `k8s/tools` with `kubeconform -strict` against Kubernetes 1.33. Custom resources such as `ExternalSecret` are checked against the community CRD catalog; only the kinds in `SKIPPED_KINDS` would be skipped, and today that list is empty. Checkov then scans the rendered manifests and `k8s/tools`. The Terraform check runs `terraform fmt -check`, Checkov, `terraform init -backend=false`, `terraform validate`, `terraform test` and tflint with each cloud's ruleset, for Terraform alone and for every capability, on Gin and on Express (the files are the same on every stack). tflint fails on errors and on warnings; the templates have none. `terraform test` uses `cli/scripts/runtime/terraform-tests/<cloud>.tftest.hcl`: every provider is mocked and every run is a plan, so it needs no account and creates nothing. It covers what `validate` cannot, such as whether a resource is connected to anything. Mocks skip the providers' own rules, so `<cloud>.offline.tftest.hcl` also plans with the real providers where they can plan a new project without their cloud. `aws.disaster-recovery.tftest.hcl` and `gcp.disaster-recovery.tftest.hcl` plan the recovery deployment the same way. They use no credentials, and the harness sends every request to a closed local port. The all-capability project has a 40-character name there, the longest Praxis accepts.

Checkov fails on any finding that `CHECKOV_ACCEPTED` in `cli/scripts/runtime/infra.mjs` does not list. That list is read from [`cli/src/generator/checkov-accepted.json`](../cli/src/generator/checkov-accepted.json), the file the generator writes each server project's `.checkov.yaml` from (Express, Django and Gin), so Praxis's check and the generated CI accept the same findings. Each accepted check carries its reason and a scope (every project, Kubernetes, or one cloud). Findings accepted only for named resources are not in that list: the templates suppress them on the resource itself (`checkov.io/skipN` annotations on the workloads, `#checkov:skip` comments in Terraform), with the same reasons, and `proLockfilesCheckov.test.ts` checks that the templates carry exactly the suppressions the file lists. In short: image digests, pull policy and the `latest` placeholder tag are release-time settings; third-party images keep their own user IDs; the data stores need a writable root; applications read secrets from environment variables; only the API has a NetworkPolicy; workers and the scheduler serve no probes. On the cloud side: flow, access and query logs, customer-managed keys, private control planes, secret rotation, and Premium-only registry features are left to the team's landing zone. On the AWS edge load balancer three findings are accepted on the resource: access logs, health checks of an Auto Scaling group that EKS owns, and AWS's anonymous IP list. Findings fixed in the templates instead: numeric non-root users for the Praxis images (the Django image now runs as uid 10001, which Kubernetes needs to verify `runAsNonRoot`), resources and security contexts on init containers and tool Jobs, no service account tokens in pods that do not call the API, a liveness probe for the blackbox exporter, the tool Jobs' namespace, no egress from the AWS database and cache security groups and a locked-down default security group, aborted multipart uploads expiring, Log4j rules in the AWS WAF and Cloud Armor, Cloud SQL encrypted-only connections and connection logging, no client certificates on GKE, and no anonymous blob access on Azure storage.

After those scans, each generated project is scanned whole with its own `.checkov.yaml`, as its CI's `checkov-action` step runs it: every framework (Dockerfile, workflows, OpenAPI, secrets, the raw and the Kustomize-rendered manifests, Terraform), with no failed check allowed. That scan accepts a few findings the narrower scans never see: the Dockerfile has no `HEALTHCHECK` (one image runs the API, worker and scheduler), the OpenAPI file has no global security requirement (the health probes are public), the raw base manifests leave the namespace to Kustomize, and `docker-compose.yml`, which holds the labelled local credentials, is skipped (only the secret scan reads it). Without `.checkov.yaml`, every Django and Gin project's CI failed that step in 1.x, Kubernetes and Terraform or not.

```bash
pipx install checkov==3.4.15                                   # CHECKOV_VERSION in infra.mjs
node cli/scripts/runtime/infra.mjs --kubernetes --terraform    # --no-checkov or --no-tflint to skip one
```

The determinism check generates each configuration twice, in separate processes with different directories, time zones and locales, and compares every file's path, bytes and executable bit.

## Full composition matrix

`cli/scripts/compose-matrix.mjs` composes, with the built CLI, every frontend and Express configuration with the starter UI (14,144 attempted, every subset of the five deployment targets; the invalid ones must be rejected by validation, not by the composer), every UI template on every target it ships for, and a broad capability set on Django and Gin: each capability alone, every pair, each capability with Terraform on all three clouds, all capabilities, and a seeded random sample. Each output is checked for a `.gitignore` that covers `.env`, a `.gitattributes`, valid `package.json` files, no unresolved tokens, no `Dockerfile.backend` in a frontend-only project and an executable `manage.py`.

```bash
npm --workspace cli run build
node cli/scripts/compose-matrix.mjs            # add --pro-random 600 for a larger Django and Gin sample
```

It exits non-zero on any failure. Run it after changing the composer or a manifest's patches, packages or environment keys.

## Django, Gin and capability evidence

The Django, Gin and capability suite checks:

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
| Schema/resolver | config tests plus the frontend and Express matrix and/or the capability matrix |
| Composer | composer tests and affected generated-project tests |
| One standard module | affected matrix configuration and lifecycle test |
| Capability | capability, Compose, Kubernetes/Terraform tests as applicable; every stack, and the capability spec |
| UI template | `ui:sync`, `ui:page`, `ui:hero -- verify`, then `ui:previews` and `ui:gallery` |
| Package contents | package test and `npm pack --dry-run` |
| Wiki/docs | `docs:check` and representative rendered-page inspection |

