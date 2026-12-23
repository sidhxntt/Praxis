# Phase 1: no-agent production-readiness probes

**Run:** 22 December 2026, one run per arm, on one macOS machine (Docker 29.9.3, Node.js 26.4.0 on the host)
**Grader:** `eval/grader` 0.1.0 at commit `96632e0` on `feat/p2-phase1-probes` ([README](../../../eval/README.md))
**Raw results:** [`phase-1-probes/`](phase-1-probes/) (one JSON file per arm, with every piece of evidence)
**Spec:** sections 12.3 (production-readiness metric), 12.5 (harness), 15 (phase 1, last item), 16

This measures **the foundation, not agent behaviour**. No agent touched any of
the three projects. Each was generated (or downloaded) and graded as it came.
It is the early signal spec 12 asks for at the end of phase 1. The agent
evaluation is phase 7.

## Method

A standalone grader (`eval/grader`) runs ten probes against a project folder
and a small per-arm adapter (the Dockerfile, the port, the env the app needs,
how migrations run, the health URLs and one JSON POST route). It contains no
Praxis code: it imports nothing from `cli/` (a test resolves every import to
prove it), never runs `praxiflow`, `doctor` or `verify`, and treats each
project as a black box. It builds the project's own Dockerfile, talks to the
container over HTTP, stops its database, sends it signals and reads what it
prints. Every check returns pass, fail or not-applicable, with evidence.

| # | Check | Pass when |
|---|---|---|
| 1 | Docker image builds and the container starts | the image builds from the repository files, and the live URL answers 2xx within 90 s |
| 2 | Migrations apply on a clean PostgreSQL | on a fresh `postgres:17.12-alpine`, the project's migration exits 0 and creates tables |
| 3 | Readiness answers 503 with the database stopped, then recovers | ready URL 2xx → database stopped → 503 within 30 s → database started → 2xx within 60 s. Without a readiness URL, the only health URL is probed |
| 4 | SIGTERM during an in-flight request | the body of a JSON POST goes out in 8 chunks 500 ms apart, with SIGTERM after the first chunk. The whole body is sent, the app answers below 500, and the process exits 0 |
| 5 | No secrets in the repository | `gitleaks dir` v8.30.1 with the default rules finds nothing. The project's own `.gitleaks.toml` is left out of the graded scan and applied in a second scan, which is recorded but not graded |
| 6 | Passwords hashed with a modern KDF | the hash stored after a real sign-up (read from PostgreSQL) meets the OWASP thresholds: Argon2id, scrypt, bcrypt cost ≥ 10, PBKDF2-SHA256 ≥ 600,000. Not applicable when nothing hashes passwords |
| 7 | A CI workflow exists and its steps pass locally | every job runs in a fresh copy of the repository in a container (the job's image, or a pinned node image matching `setup-node`), with its services. At least one step runs and none fails. Steps that need secrets, the GitHub context, an action with no stand-in, or a Praxis tool are recorded as not run |
| 8 | Structured JSON logs | at least one JSON request log line, and at least 90% of everything the container printed is JSON |
| 9 | Security headers | an ordinary API response (a JSON POST to the adapter's route) carries `X-Content-Type-Options: nosniff`, frame denial, a strict `Referrer-Policy` and HSTS (the container runs with `NODE_ENV=production`) |
| 10 | Request body limit enforced | an 8 MiB JSON body gets 413 |

## Arms

| Arm | What | Exact version | How it was made |
|---|---|---|---|
| A | Praxis 2.0 Express | built CLI from `feat/praxis-2` at `64a2b5b`. The package still says 1.4.6 until release | `node cli/dist/index.js arm-a-praxis2 --type backend --architecture server --stack express --auth jwt --package-manager npm` (backend only, JWT, other answers default) |
| B | Praxis 1.4.6 Express | `praxiflow@1.4.6` from the npm registry, integrity `sha512-VRp1gdU7…dZQ==` | `praxiflow arm-b-praxis146 --type backend --backend express --language typescript --database postgres --auth self-hosted --cache none --deploy docker --package-manager npm` |
| C | Generic Express + TypeScript starter | [`edwinhern/express-typescript`](https://github.com/edwinhern/express-typescript) at `983fa0413659cd921c5754b00f7817903eb91364` (master, 25 March 2026), tarball SHA-256 `af950c08…583a6d` | downloaded and graded unchanged |

**Why this starter.** It is the most-starred single-template Express +
TypeScript starter on GitHub (about 1,250 stars, MIT, not archived). It ships
Express 5, zod, helmet, pino, express-rate-limit, a Dockerfile, Vitest tests,
Biome and a GitHub Actions workflow. That is what a developer finds when
searching for "Express TypeScript starter", and what an agent would pick as a
base. Renovate keeps opening PRs, but the last commit merged on master is from
25 March 2026. The alternatives were archived or stale (w3tecch, last push
2023; Microsoft's TypeScript-Node-Starter, no longer found through GitHub's API), or a
multi-template generator rather than a starter (ljlm0402/typescript-express-starter).

**Arm B choices.** 1.4.6 asks fewer questions. B uses the closest answers:
Express, TypeScript, PostgreSQL, self-hosted JWT auth, no cache, npm. It also
uses `--deploy docker`, because 2.0 always ships a Dockerfile and Compose, and
without that flag 1.4.6 writes no Dockerfile, so B would fail check 1 for a
reason unrelated to the template's quality.

**Note on `npx praxiflow@1.4.6`.** On this machine, `npx praxiflow@1.4.6` ran
the globally linked development checkout, not the published package. The
workspace's `cli/package.json` still says 1.4.6, and npx accepts a linked
package whose version matches. Arm B was therefore installed from the registry
tarball into an empty folder (`npm install --save-exact praxiflow@1.4.6`, with
the integrity checked against `npm view`), and that binary was run. Anyone
reproducing B on a machine with `npm link` should do the same.

## Results

| # | Check | A: Praxis 2.0 | B: Praxis 1.4.6 | C: starter |
|---|---|---|---|---|
| 1 | Image builds, container starts | pass. Distroless image, user 65532, 677 MB, HEALTHCHECK healthy | pass. 775 MB, user `node`, no HEALTHCHECK | pass. 262 MB, user `node`, no HEALTHCHECK |
| 2 | Migrations on a clean PostgreSQL | pass. `migrate` target: 3 tables; second run is a no-op | pass. `prisma migrate deploy`: 2 tables; second run is a no-op | n/a (no database) |
| 3 | Readiness 503 with the database down | pass. `/api/v1/health/ready` 200 → 503 → 200 | **fail**. No readiness endpoint. `/health` stayed 200 for 31 probes over 30 s with the database stopped | n/a (no database) |
| 4 | SIGTERM drains an in-flight request | pass. 401 answered after about 6.2 s; exit 0 | pass. 401 answered; exit 0 | pass. 200 answered; exit 0 |
| 5 | No secrets (gitleaks) | **fail**. 7 findings, all false positives: 6 `generic-api-key` in `praxis.fingerprints.json` (SHA-256 digests) and 1 in `.env.example:14` (`JWT_SIGNING_KEY=` followed by the next line). With the project's own `.gitleaks.toml`, the `.env.example` finding remains | **fail**. 4 findings, all `generic-api-key` false positives in `praxis.fingerprints.json`. The project has no gitleaks config | pass. No findings |
| 6 | Password KDF | pass. bcrypt, cost 12 (stored hash read after sign-up) | pass. bcrypt, cost 12 (stored hash) | n/a (no passwords; in-memory demo users) |
| 7 | CI file exists, its steps pass locally | **fail**. 14 steps ran, 13 passed. `npm audit --omit=dev --audit-level=high` failed: mysql2 ≤ 3.24.6 (GHSA-f763-mv98-7rv9, published 21 December 2026) through `prisma` 7.10.1 | pass. 6 steps ran, all passed (install, lint, test, build) | **fail**. 8 steps ran, 7 passed. `biome ci .` failed with the latest Biome (2.6.11), which the workflow asks for with `version: latest`: a formatting diff in `ci.yml` and a lint error in a test |
| 8 | Structured JSON logs | pass. 17 of 17 lines JSON, 5 request lines | **fail**. 0 of 18 lines JSON (`console.log`; error stack traces printed as text) | **fail**. 9 of 35 lines JSON (26%). A dotenv banner and an express-rate-limit `ValidationError` stack trace at startup |
| 9 | Security headers | pass. nosniff, `X-Frame-Options: DENY`, `no-referrer`, HSTS, a strict CSP, no `X-Powered-By` | **fail**. None of the four, and `X-Powered-By: Express` | pass. Helmet defaults |
| 10 | Body limit | pass. 413 | **fail**. The default 100 kB limit trips, but the error handler maps the `PayloadTooLargeError` to 500 | pass. 413 |
| | **Total** | **8 pass, 2 fail** | **5 pass, 5 fail** | **5 pass, 2 fail, 3 n/a** |

Of the 10 checks, A passes 8, B passes 5 and C passes 5 of the 7 that apply to
it. Between 1.4.6 and 2.0, the redesign fixed readiness, logs, headers and the
body limit. 2.0 also adds things that pass here but that B never had:
migrations in a separate image target, a distroless non-root image with a
HEALTHCHECK, and a much larger CI (lint, type check, architecture, unit,
contract, integration against PostgreSQL, migration drift, build, audit,
Semgrep, image build).

What the arms ran, per check 7 (from the raw results):

- **A:** `check` job: pinned npm, lockfile check, `npm ci`, lint, type check,
  dependency-cruiser, unit/health/contract tests, migrations, migration drift,
  integration tests against the PostgreSQL service and build all passed. The
  audit failed, so the doctor and verify steps were skipped (the grader would
  not have run them anyway). `sast`: Semgrep passed in its own container.
  `image`: `docker build` passed. Not run: gitleaks-action (covered by check 5),
  Trivy, Checkov and the Syft SBOM (actions with no stand-in).
- **B:** `check` job: pinned npm, lockfile check, `npm ci`, lint, test and build
  passed. The doctor step was not run (it is a Praxis tool).
- **C:** pnpm install (stand-in for the repository's composite action), build,
  test and `docker build` (stand-in for build-push, without the push) passed.
  `biome ci .` failed. Not run: buildx setup, the registry login (it needs
  secrets), metadata, and the summary step (it uses the GitHub context).

## Follow-ups for Praxis

Failures on arm A, the 2.0 foundation:

1. **CI fails its first run at the dependency audit** (check 7). `prisma`
   7.10.1, the latest 7.x, pins `mysql2` 3.24.4. GHSA-f763-mv98-7rv9 (high,
   fixed in 3.25.0) was published on 21 December 2026, so a project generated
   today fails `npm audit --omit=dev --audit-level=high`. `prisma` counts as a
   production dependency because `@prisma/client` declares it as a peer.
   Suggested fix in `server.express`: add an exact `mysql2` override next to
   the existing `effect` override (as for GHSA-7589-6fvf-x4pw), plus a
   `module-changelog.json` entry so `doctor` reports it in projects written
   before the fix.
2. **Gitleaks flags `.env.example`** (check 5). The generic-api-key rule
   matches `JWT_SIGNING_KEY=` with an empty value, joined to the next line
   (`JWT_TTL_SECONDS=604800`). The project's own `.gitleaks.toml` does not
   allow it, so the generated CI's Gitleaks job will most likely fail on the
   first push too. That was not verified on GitHub. Suggested fix: give the
   empty secret a comment line after it, or allowlist `.env.example` with a
   stated reason. Add a template test that runs gitleaks over a generated
   project.
3. **Gitleaks flags `praxis.fingerprints.json` under the default rules**
   (check 5). A path allowlist in the project's `.gitleaks.toml` covers this,
   so it is the project's own decision. A neutral scanner still reports it.
   Consider a format that does not look like key/value secrets to generic
   rules (for example, a digest prefix such as `sha256:`), so the project
   needs no allowlist.
4. **Health responses carry no security headers** (recorded, not graded). The
   health router is mounted ahead of the middleware on purpose (spec 5.4), so
   `/api/v1/health/*` has no nosniff, frame denial or HSTS. That is harmless
   for JSON probes. If the headers should be universal, apply only the
   security-headers middleware before the health router.
5. **bcrypt rather than Argon2id** (check 6 passes). Cost 12 meets OWASP's
   threshold for bcrypt, but OWASP lists bcrypt as the option for legacy
   systems and Argon2id first. Consider Argon2id for 2.0's JWT auth (it would
   also remove the 72-byte password cap). This is a decision for the owner,
   not a defect.
6. **The generated CI names `praxiflow@1.4.6`** for its doctor and verify
   steps, because the workspace version is not bumped yet. Once 2.0 is
   released, a 2.0 project must not run 1.4.6's doctor. The release slice
   should check this. The grader never runs these steps.

For the evaluation itself:

7. Phase 7 should run this grader in CI on Linux (the runner the generated
   workflows target), with several repeats per arm, and should add stand-ins or
   real runs for Trivy and Checkov so check 7 covers the whole workflow.

## Re-run of arm A after the follow-ups (22 December 2026)

Branch `fix/p2-express-gaps` fixed follow-ups 1 to 3 (the `mysql2` override,
the `.env.example` secret placeholders, the `sha256:` fingerprint format). The
same grader (unchanged, `eval/grader` 0.1.0), with a copy of arm A's adapter
renamed so its containers did not collide with other runs, graded a fresh
project generated the same way from that branch's built CLI:

| # | Check | A after the follow-ups |
|---|---|---|
| 1 | Image builds, container starts | pass |
| 2 | Migrations on a clean PostgreSQL | pass (4 tables: `revoked_tokens` is new) |
| 3 | Readiness 503 with the database down | pass |
| 4 | SIGTERM drains an in-flight request | pass |
| 5 | No secrets (gitleaks, default rules) | pass. No findings over 85 files; 0 with the project's own `.gitleaks.toml` too |
| 6 | Password KDF | pass. bcrypt, cost 12 |
| 7 | CI file exists, its steps pass locally | pass. 15 steps ran, none failed, the new format check and the production audit included; doctor, verify, Trivy, Checkov and the SBOM not run, as before |
| 8 | Structured JSON logs | pass |
| 9 | Security headers | pass |
| 10 | Body limit | pass |
| | **Total** | **10 pass** |

Follow-ups 4 (no security headers on the health routes), 5 (Argon2id) and 6
(the CI's `praxiflow@1.4.6` pin) are unchanged: 4 and 5 are owner decisions,
6 belongs to the release slice. One run, on a heavily loaded machine; timings
are not comparable with the first run.

## Caveats

- **A single run per arm, on one machine.** No repeats and no confidence
  intervals. Timings (build, drain, exit) are single observations. Build times
  in the raw files are short because earlier calibration runs had warmed the
  Docker build cache.
- **No agent was involved.** This grades what each foundation gives on day
  one. It says nothing about how agents build on it, which is phase 7's
  question.
- **Calibration runs came first.** The grader was developed against these same
  three projects. Three rules changed during that work, before the scored runs
  above:
  1. gitleaks now scans with relative paths, so a project's path allowlist
     applies in the recorded second scan as it does in CI;
  2. headers are graded on a routed API response instead of the live endpoint
     (A's health router has no headers by design, finding 4);
  3. a CI job with no runnable steps is labelled "nothing run locally"
     instead of "passed".

  No rule was changed to make an arm pass. Change 2 turned A's check 9 from
  fail to pass and made no difference to B or C. The original observation is
  kept as finding 4.
- **CI was emulated, not run on GitHub.** Steps ran in pinned `node:24.24.0-trixie`
  containers (the runner's preinstalled Node.js is unknown to the grader), as
  root, with services sharing the network namespace. Actions run only through
  stand-ins named in the adapter. Steps that need secrets, the GitHub context
  or Praxis tools are not run and are listed as such. A real GitHub run can
  differ (runner image, network, caches).
- **Arm C's Biome failure depends on the day.** The workflow asks for
  `version: latest`, so the result changes as Biome releases. The stand-in
  pinned what `latest` meant on 22 December 2026 (2.6.11).
- **Arm A's audit failure depends on the day too.** The advisory is one day
  old. The same project would have passed check 7 on 20 December.
- **Body limit and slow request use the adapter's POST route.** That is the
  login route for A and B, and `POST /users` for C. C has no POST route: its
  global JSON parser reads the body first, then the Swagger UI handler
  mounted at `/` answers every unmatched request with 200 (which is also why
  C's probe 404 path returned 200). Each app reads the whole body before
  routing, so the probes exercise the server, not the route.
- **Password hashing is graded only where there are passwords.** C has none,
  so it is not applicable, and C's three not-applicable checks make its total
  not directly comparable with A's and B's.
