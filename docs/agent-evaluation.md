# Agent evaluation

Praxis claims that coding agents build better production software inside a
generated project than on a bare folder or a popular starter. The evaluation is
how that claim is tested, and how it would be falsified. It lives in
[`eval/`](https://github.com/sidhxntt/Praxis/tree/main/eval).
**It has not been run yet, so there is no measured result to quote.**

Everything here is scoped to **Express**, the stack the redesign rebuilt first,
and to **Claude Code** as the agent. The claims the report may make are scoped
the same way.

## How it is set up

| Piece | What it is |
|---|---|
| Arms | A: an empty folder. B: a pinned generic Express + TypeScript starter. C: a Praxis Express project, with its agent files, MCP tools and `praxiflow verify`. D: arm C with those removed. |
| Praxis versions | 1.4.6, installed from npm where it is frozen, and the 2.0 build. The difference between them measures the redesign. |
| Tasks | 13: three greenfield builds, eight day-two changes, and two sequences of eight changes made in order on one repository. |
| Agent | Claude Code in headless mode, one pinned version and one pinned model id, with a turn limit and a wall-clock limit per task. |
| Sandbox | One clean container per run: the same image, the same tools and the same limits for every arm. |

Every arm gets the same prompt, the same fixed API contract and the same tool
list. What differs is what the repository already contains — which is the thing
being measured.

## How a task is written

A task is a folder: the prompt, the contract every arm is graded against,
**hidden tests the agent never sees**, the production-readiness probes that
apply, a reference solution and a deliberately broken one. The broken solution
is an overlay on top of the reference, so it holds nothing but the defect, and
`task.yaml` says in one line what that defect is.

The hidden tests speak HTTP and assert the contract only: status codes and the
declared response fields, never an error-envelope shape, a folder layout or a
dependency list. That is what lets the same test file grade a dependency-free
Node application and a Praxis project the same way.

Four of the thirteen tasks are **held out**: they are stored so they can be
excluded from development use, and the pilot scores the whole set once. The
strongest held-out tasks would be written by someone other than the owner; the
set says so, and records each task's author.

## How it is graded

The grader is a separate package that **contains no Praxis code**: it imports
nothing from `cli/`, depends on no Praxis package, and never runs `praxiflow`,
`doctor` or `verify`. A test resolves every import to prove it. Grading Praxis
by Praxis's own rules would prove nothing.

| Metric | Measured by |
|---|---|
| Correctness | the task's hidden black-box HTTP tests |
| Production readiness | the ten probes of [the phase 1 grader](https://github.com/sidhxntt/Praxis/blob/main/docs/superpowers/results/phase-1-probes.md): the image builds and starts, migrations apply, readiness answers 503 with the database stopped, SIGTERM drains an in-flight request, no secrets, a modern password KDF, CI runs, JSON logs, security headers, a body limit |
| Security | Semgrep, Trivy and Gitleaks, each pinned by digest, and `npm audit` |
| Consistency | similarity of folder layout, file set and dependencies across the repeats of one task |
| Drift | after a sequence: findings under a neutral layering rule set, and whether earlier steps' tests still pass |
| Cost | tokens, turns, tool calls and wall-clock time, from the transcript |
| Reviewability | files changed, lines changed, and how much of the change is tests |

The layering rules used for drift are deliberately not Praxis's: a file in one
feature folder must not reach into another feature's internals, imports must not
form a cycle, the environment is read in the entry point or a configuration
folder, and an import must not climb three or more folders. They judge the
reference solutions too, and they find things there.

## Fairness

- The same model, agent version, prompt, tool access, network and limits for
  every arm.
- At least five runs per arm and task for the full study, three for the pilot.
  Every number is reported as a mean with a 95% confidence interval.
- The metrics, thresholds and analysis plan were committed **before the first
  scored run**, in
  [`eval/PREREGISTRATION.md`](https://github.com/sidhxntt/Praxis/blob/main/eval/PREREGISTRATION.md).
- The grader was **calibrated first**: for every task, the reference solution
  passes and the broken one fails, on arm A and on arm C with the 2.0 build.
- Tasks, harness, raw transcripts and results are published, including the
  failures. A result that does not reach the preregistered margins is published
  as "no effect measured at this sample size", never as a success.

## Running it

The evaluation never runs on a pull request. `.github/workflows/eval.yml` is
dispatched by hand, and its default is the calibration, which runs no agent and
needs no credentials. A scored run needs model access, which the owner provides
as a repository secret: either a Claude subscription token
(`CLAUDE_CODE_OAUTH_TOKEN`, from `claude setup-token`) or an API key
(`ANTHROPIC_API_KEY`) with a spend limit set in the Anthropic console.

Locally, with Docker and Node.js 22 or later:

```bash
(cd eval && npm ci && cd grader && npm ci && npm test)  # the grader, including the isolation test
node eval/runner/bin/tasks.mjs --check                 # the task set
node eval/runner/bin/calibrate.mjs --arms a --port 41800
node eval/runner/bin/build-image.mjs                   # the agent's container
node eval/runner/bin/run.mjs --task gf-bookings --arm c --model <id> --port 41790 --security --readiness
node eval/report/bin/report.mjs --runs eval/runs --out eval/results/pilot
```

`--security` and `--readiness` are what collect M3 and M2. They are off by
default because each one adds an image build, and a scored run needs both: two
of the three primary metrics come from them.

[`eval/README.md`](https://github.com/sidhxntt/Praxis/blob/main/eval/README.md)
has the full instructions, including what each run folder holds.

## Status

- The no-agent production-readiness probes ran at the end of phase 1:
  [results](https://github.com/sidhxntt/Praxis/blob/main/docs/superpowers/results/phase-1-probes.md).
- The harness, the task set, the preregistration and the calibration are
  committed.
- The pilot has not run: it needs model access, which only the owner has.
