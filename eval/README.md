# Praxis evaluation

This folder holds the independent evaluation of Praxis (spec section 12). The
agent evaluation itself is phase 7. What exists today is its first piece: the
**production-readiness grader** (`grader/`), used at the end of phase 1 to probe
freshly generated projects with no agent involved.

```text
eval/
└── grader/              black-box production-readiness probes (spec 12.3, 12.5)
    ├── bin/grade.mjs    command line
    ├── src/             checks, and helpers for Docker, HTTP, workflows and analysis
    ├── adapters/        one small JSON file per arm: what the grader cannot discover
    └── test/            unit tests, and the test that the grader holds no Praxis code
```

Phase 7 adds `tasks/`, `arms/`, `runner/`, `report/` and `PREREGISTRATION.md`
beside it (spec 12.5).

## The rule: no Praxis code in the grader

The grader must not grade Praxis by Praxis's own rules (spec 12.3). So:

- it imports nothing from `cli/` and depends on no Praxis package. Its only
  dependency is `yaml` (exact version, own lockfile);
- it never runs `praxiflow`, `doctor` or `verify`. A CI step that calls
  `praxiflow` is recorded as not run;
- it treats every project as a black box: it builds the project's own
  Dockerfile, talks to the container over HTTP, stops its database, sends it
  signals and reads what it prints.

`test/isolation.test.mjs` enforces the first two points. It resolves every
import, because the repository root's `node_modules/praxiflow` links to `cli/`
and Node's parent-folder lookup would otherwise find it.

## Running it

Requirements: Node.js 22 or later and a running Docker daemon. Nothing else is
installed on the host: gitleaks, PostgreSQL and the CI runner images are pinned
containers (`src/lib/docker.mjs`).

```bash
cd eval/grader
npm ci
npm test                                   # unit and isolation tests, no Docker needed

node bin/grade.mjs --project <dir> --adapter adapters/<arm>.json --out <arm>.json
node bin/grade.mjs --table a.json b.json c.json   # Markdown table of several runs
```

Options: `--port <n>` (the host port for the app, default 41180, bound to
127.0.0.1), `--skip-ci`, `--keep-images`, `--keep-work`. The grader exits 0
when it ran, whatever the verdicts, and 1 when it could not run.

Every container, network and image it creates is named `p1probes-<arm>-…` and
removed at the end, also when a check fails. It works on a copy of the
repository files (what git would commit: tracked and untracked, minus ignored),
never on the project folder itself.

## The ten checks

Each check returns `pass`, `fail` or `not-applicable`, with evidence.

| # | Check | How |
|---|---|---|
| 1 | Docker image builds and the container starts | `docker build` of the adapter's Dockerfile from the repository copy; run it with the adapter's env; the live URL must answer 2xx within 90 s. Image size, user and HEALTHCHECK status are recorded. |
| 2 | Migrations apply on a clean PostgreSQL | a fresh `postgres:17.12-alpine`; the adapter's migration (a Dockerfile target, or a command in the app image) must exit 0 and create tables. A second run is recorded. Not applicable without a database. |
| 3 | Readiness answers 503 with the database stopped, then recovers | ready URL 2xx → `docker stop` the database → 503 within 30 s → `docker start` → 2xx within 60 s. Without a readiness URL the only health URL is probed. Not applicable without a database. |
| 4 | SIGTERM during an in-flight request | a JSON POST whose body is sent in 8 chunks 500 ms apart; SIGTERM (`docker kill --signal SIGTERM`) after the first chunk. Pass: the whole body is sent, the app answers it with a status below 500, and the process exits 0 within 45 s. |
| 5 | No secrets in the repository | `gitleaks dir` (v8.30.1) over the repository copy with the default rules; the project's own `.gitleaks.toml` / `.gitleaksignore` are removed for the graded scan and applied in a second, recorded scan. |
| 6 | Passwords hashed with a modern KDF | the source (tests excluded) is scanned for argon2, bcrypt, scrypt, PBKDF2 and plain digests; when the adapter names a sign-up route, a user is registered and the stored hash is read from PostgreSQL and classified. Thresholds follow the OWASP Password Storage Cheat Sheet (Argon2id; scrypt; bcrypt cost ≥ 10; PBKDF2-SHA256 ≥ 600,000). Not applicable when nothing hashes passwords. |
| 7 | A CI workflow exists and its steps pass locally | each job of each workflow runs in a fresh repository copy, in the job's container image or a pinned node image matching `setup-node`, with its `services:` in the same network namespace. `if:` conditions on `env` and job status are evaluated; `docker …` steps run on the host. Steps that need secrets, the GitHub context, an action without a stand-in, or a Praxis tool are recorded as not run. Pass: at least one step ran and none failed. |
| 8 | Structured JSON logs | everything the container printed: at least one JSON request line and at least 90% JSON lines. |
| 9 | Security headers | on an ordinary API response (a JSON POST to the adapter's route): `X-Content-Type-Options: nosniff`, frame denial, a strict `Referrer-Policy`, HSTS. The live endpoint's headers, `X-Powered-By` and CSP are recorded. |
| 10 | Request body limit enforced | an 8 MiB JSON body to the same route must get 413. |

## Adapters

An adapter is the few facts the grader cannot discover on its own:

```json
{
  "name": "praxis-2.0-express",
  "image": { "dockerfile": "Dockerfile", "context": "." },
  "app": { "port": 4000, "env": { "NODE_ENV": "production", "DATABASE_URL": "{{databaseUrl}}", "JWT_SIGNING_KEY": "{{secret}}" } },
  "database": { "kind": "postgres" },
  "migrate": { "mode": "image-target", "target": "migrate" },
  "http": { "live": "/api/v1/health/live", "ready": "/api/v1/health/ready", "post": "/api/v1/auth/login" },
  "passwords": { "register": { "path": "/api/v1/auth/register", "body": { "email": "{{email}}", "password": "{{password}}" } }, "hashQuery": "select password_hash from users order by created_at desc limit 1" },
  "ci": { "emulate": { "owner/action": { "commands": ["…"], "note": "why this stands in for the action" } } }
}
```

`{{databaseUrl}}`, `{{secret}}`, `{{email}}` and `{{password}}` are generated per
run and never written to the results. `migrate.mode` is `image-target` (a
Dockerfile target that migrates and exits) or `app-image` (a `command` run in
the app image). `ci.emulate` maps an action to the shell commands that stand in
for it; the result names every stand-in.

## Results

- Phase 1, no agent: [`docs/superpowers/results/phase-1-probes.md`](../docs/superpowers/results/phase-1-probes.md).
