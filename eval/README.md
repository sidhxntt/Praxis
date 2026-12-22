# Praxis evaluation

The independent experiment behind the claim that agents build better on a Praxis
foundation (spec section 12). It is phase 7 of the 2.0 redesign.

```text
eval/
├── tasks/              13 tasks: prompt, contract, hidden tests, solutions
│   ├── _lib/           the HTTP client the hidden tests use
│   └── _shared/        the kit a bare reference application is built from
├── baselines/          the repository state a day-two task starts from, per shape
├── arms/               A bare, B pinned starter, C Praxis, D Praxis without agent context
├── runner/             one clean container per run; --dry-run replays a stored solution
├── grader/             black-box grading and the metrics; holds no Praxis code
├── report/             means with 95% intervals, and 1.4.6 against 2.0
├── results/            calibration and, once run, the pilot
└── PREREGISTRATION.md  metrics, thresholds and the analysis plan, fixed in advance
```

Two packages, each with its own lockfile and exact dependencies: the harness
(`eval/package.json`: tasks, arms, runner, report) and the grader
(`eval/grader/package.json`). Neither is a workspace of the repository root, so
neither shares `node_modules` with `cli/`.

## The rule: no Praxis code in the grader

The grader must not grade Praxis by Praxis's own rules (spec 12.3), so it
imports nothing from `cli/`, depends on no Praxis package, and never runs
`praxiflow`, its architecture check or its verification command. It treats every
project as a black box: it starts the application the way the arm says, talks to
it over HTTP, reads what it printed, scans the files a reviewer would receive.
`grader/test/isolation.test.mjs` enforces this, resolving every import, because
the repository root's `node_modules/praxiflow` links to `cli/`.

## The tasks

`node runner/bin/tasks.mjs` lists them; `--check` validates every one.

| Kind | Count | What they are |
|---|---|---|
| greenfield | 3 | a booking API with a reminder job, an inventory API with stock reservations and retry-safe writes, a short-link API with redirects (held out) |
| day-two | 8 | add an endpoint, add cursor pagination, protect a route, validate a body, add a field with a migration, add a background job, add a per-user rate limit (held out), fix a seeded ownership bug (held out) |
| sequence | 2 | eight changes in order on one repository: `seq-orders-core`, and `seq-orders-growth` (held out) |

Each task folder holds `task.yaml` (prompt, contract, probes, budget, the note
on what the broken solution gets wrong), hidden tests the agent never sees, and
a reference and a broken solution for each arm shape. **The broken solution is
an overlay on top of its reference**, so it holds only the defect.

**A sequence step owns its own slice of the contract** (`steps[].contract`), and
the step's prompt carries that slice, the general rules and the start command —
never the lines a later step will ask for. The task's whole contract is the
union of the steps', used only for the grading at the end. Step 1 that already
knew about step 8 would have nothing left for the drift metric to measure
(spec 12.2).

**Held-out tasks** (4 of 13, `heldOut: true`) are excluded from development use:
`node runner/bin/tasks.mjs --held-out exclude` is the list to develop against,
and the pilot scores the whole set once. Held-out tasks are the stronger
evidence, and the strongest would be **held-out tasks written by someone other
than the owner** — someone who did not build Praxis and cannot aim a task at its
strengths. The four here were written by the owner; a reviewer adding one or two
of their own, with their own hidden tests, is the next thing this set needs
(`author: external` records that in `task.yaml`).

The hidden tests assert the task's contract and nothing else: status codes and
the declared response fields, never a framework's error-envelope shape, folder
layout or dependency list. That is what lets one test file grade every arm.

## The arms

See [`arms/README.md`](arms/README.md). Arms C and D take `--praxis-version 2.0`
(the repository's own build) or `1.4.6` (the frozen package from npm), which is
how the redesign is measured against its predecessor.

## Running it

Requirements: Node.js 22 or later, Docker, and — for a real run — model access.

```bash
cd eval && npm ci            # harness
cd grader && npm ci && npm test   # grader: unit, metrics and isolation tests
```

### The pilot, with a Claude subscription or an API key

The runner takes whichever is set, records which one it used, and never records
its value:

```bash
# a Claude subscription (no API credits needed): one token, from
#   claude setup-token
export CLAUDE_CODE_OAUTH_TOKEN=...

# or API credits, with a spend limit set in the Anthropic console
export ANTHROPIC_API_KEY=...

npm run build:cli                      # in the repository root, for arm C at 2.0

node eval/runner/bin/build-image.mjs         # the agent's container, cached by tag

node eval/runner/bin/run.mjs \
  --task gf-bookings --arm c --praxis-version 2.0 \
  --model <the pinned model id> --repeat 1 --port 41790 \
  --security --readiness
```

`--security` and `--readiness` are **not optional for a scored run**: they
collect M3 and M2, two of the three primary metrics
([PREREGISTRATION.md](PREREGISTRATION.md) §3), and without them the report
shows "—" for both and neither C1 nor C2 can be decided. They are off by
default because each adds an image build and the scanners' own images, which a
smoke run does not want.

Every agent session runs in `praxis-eval-runner:claude-<version>`, built from
[`runner/docker/Dockerfile`](runner/docker/Dockerfile). The runner builds it
before the first session and the build is cached by tag;
`node eval/runner/bin/build-image.mjs` warms it by hand.

Arms C and D differ by whether the Praxis MCP server is configured, so the
server has to be reachable **inside** that container. 1.4.6 comes from npm the
way any user would get it (`npx praxiflow@1.4.6 mcp`); the 2.0 build is not
published, so its package is mounted read-only at `/opt/praxis` — only the files
`cli/package.json` ships, plus the two `node_modules` folders that resolve its
five dependencies. The agent sees the same surface `npx praxiflow` would give
it and none of the repository's source, tests or specs. The run's `mcp.json` is
mounted as a file of its own, and `mcp__praxis` is added to the allowed-tool
list only for an arm configured with the server — headless mode denies what is
not listed, so without that arm C would be arm D with instruction files.

One run per command, so a pilot is a loop over arm × task × repeat. Each run
writes a folder under `eval/runs/`:

| File | What it is |
|---|---|
| `run.json` | the arm, the task, the provenance, the diff summary, the verdict |
| `prompt.txt` (or `prompt-<n>-<step>.txt`) | exactly what the agent was given |
| `transcript.jsonl` | what the agent streamed, line by line |
| `changes.patch`, `changes.numstat` | the change against the starting state |
| `launch.json` | how the grader started the result |
| `grading.json` | the hidden tests, test by test |
| `metrics.json` | cost, reviewability, drift, and the scanners with `--security` |
| `readiness.json` | the ten production-readiness probes, with `--readiness` |
| `mcp.json` | the MCP server the arm was given, when it was given one |

Then:

```bash
node eval/report/bin/report.mjs --runs eval/runs --out eval/results/pilot
```

`--model` is required for an agent run: the model id is part of the experiment
and the runner refuses to guess it. Without credentials the runner stops before
it would call anything.

### Without an agent

`--dry-run` replays a stored solution instead of running an agent, which is how
the grader is calibrated and how the harness is tested. It calls no model API:

```bash
node eval/runner/bin/run.mjs --task d2-add-endpoint --arm a --dry-run --port 41800
node eval/runner/bin/run.mjs --task d2-add-endpoint --arm c --dry-run --solution broken --port 41800
```

## Calibration

Before any scored run, every reference solution must pass and every broken
solution must fail (spec 12.4):

```bash
node eval/runner/bin/calibrate.mjs --arms a --port 41800 --out eval/results/calibration/arm-a.json
node eval/runner/bin/calibrate.mjs --arms c --praxis-version 2.0 --port 41820 --out eval/results/calibration/arm-c-2.0.json
```

It exits 1 when one expectation does not hold and names it. The committed
results are in [`results/calibration/`](results/calibration/).

Calibration prepares each arm once and clones it per run (every calibration run
of one arm starts from the same state by construction), which turns arm C from
minutes per run into seconds. `--no-cache` sets the arm up for every run, as a
scored run always does. A run whose PostgreSQL could not start — a busy Docker
daemon on a shared machine — is reported as `not-run` and retried once, never
counted against a solution.

## In CI

[`.github/workflows/eval.yml`](../.github/workflows/eval.yml) runs it on manual
dispatch only — never on a pull request — with the model credentials as
repository secrets the owner sets. The workflow's default is the calibration,
which needs no credentials at all.

## What the metrics measure

| Metric | Where |
|---|---|
| Correctness | `grader/src/task/correctness.mjs` — the hidden tests over HTTP |
| Production readiness | `grader/src/run.mjs` — the ten probes, as in phase 1 |
| Security | `grader/src/metrics/security.mjs` — Semgrep, Trivy, Gitleaks, `npm audit`, each pinned |
| Consistency | `grader/src/metrics/consistency.mjs`, called from `report/src/aggregate.mjs` — layout, files and dependencies across the repeats of one task on one arm, which are only together in the report |
| Drift | `grader/src/metrics/drift.mjs` — four neutral layering rules, none of them Praxis's |
| Cost | `grader/src/metrics/cost.mjs` — tokens, turns, tool calls, time, from the transcript |
| Reviewability | `grader/src/metrics/reviewability.mjs` — diff size and the share that is tests |

The neutral drift rules judge the reference solutions too, and they find things:
the dependency-free reference applications read the environment outside a
configuration folder, for instance. That is the point of a neutral rule set — it
is not tuned to make anything look good, including this harness.

## Results

- Phase 1, no agent: [`docs/superpowers/results/phase-1-probes.md`](../docs/superpowers/results/phase-1-probes.md)
- Grader calibration: [`results/calibration/`](results/calibration/)
- The pilot: not run yet. It needs model access, which only the owner has.
