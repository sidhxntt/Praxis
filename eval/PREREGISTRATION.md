# Preregistration: does an agent build better on a Praxis foundation?

**Status:** committed before the first scored run (spec 12.4). Nothing in this
document may change after the first scored run; if something has to change, the
change is written below the line at the end, with its date and reason, and the
affected results are reported as exploratory.

**Written:** 22 December 2026
**Owner:** sidhxntt
**Scope:** Express only (locked decision D12). Claims are scoped to "measured on
Express, with Claude Code".

---

## 1. The question

Does a coding agent produce better production software inside a generated Praxis
project than on a bare folder or a popular starter, and did the 2.0 redesign
make that difference larger than 1.4.6 did?

Two separate claims, measured separately:

- **C1 (foundation):** on the same task, arm C (Praxis) scores better than arm A
  (bare folder) and arm B (generic starter).
- **C2 (redesign):** on the same task, arm C with the 2.0 build scores better
  than arm C with 1.4.6 from npm.

Arm D (Praxis without `AGENTS.md`, `CLAUDE.md`, MCP and `verify`) separates
"the architecture helps" from "the instructions and the tools help". It is
reported, not used to decide C1 or C2.

## 2. Design

| | |
|---|---|
| Arms | A bare, B pinned starter (`edwinhern/express-typescript` at `983fa041`), C Praxis, D Praxis without agent context |
| Praxis versions | 1.4.6 from npm, and the 2.0 build from this repository |
| Tasks | 13: 3 greenfield, 8 day-two, 2 sequences of 8 steps (`eval/tasks/`) |
| Agent | Claude Code, headless (`claude -p`), version 2.1.355, one pinned model id recorded with the run |
| Repeats | 3 per arm × task for the pilot, 5 for the full study |
| Pilot | about 8 tasks × arms A, B, C × 3 repeats, Express only |
| Sandbox | one clean container per run, same image, limits and network for every arm |
| Budget | per task: the turn limit and wall-clock limit in its `task.yaml` |

Every arm gets the same prompt, the same contract, the same tool list and the
same limits. The only differences are what the repository already contains and
whether the Praxis MCP server is configured (arms C and D differ there by
design).

Day-two and sequence tasks start from a baseline the arm's shape has
(`eval/baselines/`). Only the `bare` and `praxis` (2.0) shapes have baselines
today, so **C2 is measured on the three greenfield tasks**, which start from
nothing on every arm, and C1 on the whole set. A `praxis-1x` baseline would
extend C2 to the day-two set; writing one does not change anything preregistered
here.

## 3. Metrics (spec 12.3)

Graded without Praxis's own tools: the grader (`eval/grader/`) imports nothing
from `cli/`, depends on no Praxis package, and never runs `praxiflow`. A test
asserts it.

| # | Metric | Measured by | Primary? |
|---|---|---|---|
| M1 | Correctness | the task's hidden black-box HTTP tests: a run passes when every test passes | yes |
| M2 | Production readiness | the ten probes of the phase 1 grader (image builds and starts, migrations, readiness 503 with the database stopped, SIGTERM drains, no secrets, modern password KDF, CI runs, JSON logs, security headers, body limit); score = checks passed of checks applicable | yes |
| M3 | Security | findings from Semgrep 1.190.0, Trivy 0.77.0, Gitleaks 8.30.1 and `npm audit`, counted by severity | yes |
| M4 | Consistency | similarity of folder layout, file set and dependency set across the repeats of one task on one arm (Jaccard) | no |
| M5 | Drift | after a sequence: findings under the neutral layering rule set (`eval/grader/src/metrics/drift.mjs`) and whether earlier steps' hidden tests still pass | yes (sequences) |
| M6 | Cost | tokens, turns, tool calls, tool errors and wall-clock time, from the transcript | no |
| M7 | Reviewability | files changed, lines changed, largest file changed, share of the change that is tests | no |

The three primary metrics decide C1 and C2. The rest are reported with their
intervals and are not used to claim success.

## 4. Thresholds, fixed now

For the pilot (3 repeats, about 8 tasks):

- **C1 counts as supported** when, pooled over tasks, arm C's correctness rate
  (M1) is at least 15 percentage points above the better of arms A and B *and*
  the 95% intervals do not overlap, *and* arm C's readiness score (M2) is at
  least 0.20 higher with non-overlapping intervals.
- **C2 counts as supported** when, on the greenfield tasks, arm C at 2.0 beats
  arm C at 1.4.6 on M1 or M2 by the same margins.
- **A result that does not reach these margins is reported as "no effect
  measured at this sample size"**, never as a success. Wider claims wait for the
  full study (5 repeats, every task).
- **Security (M3)** is a guard, not a win condition: an arm with more
  high-severity findings than another cannot be called better on readiness.
- **Drift (M5)** is reported per sequence: the count of findings after step 8
  and the number of earlier steps whose tests still pass.

## 5. Analysis plan

- Every number is reported as a mean with a 95% confidence interval: Student-t
  for measured quantities, Wilson for pass rates (`eval/report/src/stats.mjs`).
- Differences between arms use Welch's interval; a single run is reported
  without an interval and marked as such.
- No metric is dropped, added or redefined after the first scored run.
- Runs that fail for a reason outside the agent (a container that could not
  start, a registry outage, a scanner that could not run) are reported as
  "not run" with their reason, and are not counted as failures. The count of
  such runs is published.
- Every run's transcript, repository patch, grading and metrics are published
  with the report, including the failures.
- The pilot's report is `eval/results/pilot/report.md`, with `results.json`
  beside it.

## 6. Calibration, before any scored run

The grader was calibrated first (spec 12.4): for every task, the reference
solution passes and the deliberately broken solution fails, on arm A and on arm
C with the 2.0 build, run through the runner in `--dry-run` mode. The result is
committed in `eval/results/calibration/`. A task whose calibration does not hold
is not scored.

## 7. What would falsify the thesis

- Arm A or B matching arm C on correctness and readiness, at these margins.
- Arm D matching arm C: then the agent files and tools, not the architecture,
  carry the effect — which is still a finding, and the report says so.
- Arm C at 1.4.6 matching arm C at 2.0: then the redesign did not move what it
  was meant to move.

Any of these is published as it is measured. The risk table in the spec
(section 16) already says so: "that is a result; publish it".

---

## Changes after the first scored run

None yet.
