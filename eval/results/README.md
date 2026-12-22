# Results

What has been measured, with the raw output beside it.

| Folder | What it is |
|---|---|
| [`calibration/`](calibration/) | the grader calibration: for every task, the reference solution passes and the deliberately broken one fails, on arm A and on arm C with the 2.0 build (spec 12.4). No agent and no model API is involved: the runs go through the runner in `--dry-run` mode. |
| `pilot/` | the pilot's `report.md`, `results.json` and one folder per run. Not here yet: a scored run needs model access, which only the owner has. |

The no-agent production-readiness probes of phase 1 are recorded separately, in
[`docs/superpowers/results/phase-1-probes.md`](../../docs/superpowers/results/phase-1-probes.md).

A calibration file records, for every task, arm and solution: what was expected,
what happened, how long it took, and the grader's own line of output. Rerun it
with:

```bash
node eval/runner/bin/calibrate.mjs --arms a --port 41800 --out eval/results/calibration/arm-a.json
node eval/runner/bin/calibrate.mjs --arms c --praxis-version 2.0 --port 41820 --out eval/results/calibration/arm-c-2.0.json
```
