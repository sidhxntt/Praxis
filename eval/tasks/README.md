# Tasks

One folder per task. `node ../runner/bin/tasks.mjs --check` validates every one
of them, and the harness's test suite does the same.

```text
<task-id>/
├── task.yaml                    the prompt, the contract, the probes, the budget
├── tests/                       hidden black-box tests (node --test, HTTP only)
│   └── <step>/                  for a sequence: one folder per step
├── seed/<shape>/                a bug-fixing task's seeded defect (optional)
└── solutions/
    ├── reference/<shape>/       what a good answer looks like
    └── broken/<shape>/          the same, with one deliberate defect
```

`<shape>` is `bare` (arms A and B) or `praxis` (arms C and D on the 2.0 build).

## task.yaml

| Key | What it is |
|---|---|
| `id` | the folder's name |
| `kind` | `greenfield`, `day-two` or `sequence` |
| `title` | one line |
| `heldOut` | `true` keeps the task out of development use |
| `author` | `owner` or `external` — who wrote it |
| `baseline` | `none`, or the baseline the task starts from (`eval/baselines/<shape>/<name>`) |
| `seed` | `true` when the task seeds a defect into the starting state |
| `env` | environment the graded application is started with; the prompt names each variable, and the tests see it as `EVAL_<NAME>` |
| `budget` | `maxTurns` and `wallClockSeconds` for the agent |
| `prompt` | what the agent is given (a sequence puts its prompts in `steps`) |
| `contract` | `start`, `endpoints` and `rules`: the fixed API contract every arm is graded against |
| `probes` | which of the ten production-readiness checks apply |
| `brokenNote` | one line saying what the broken solution gets wrong |
| `steps` | a sequence's 8 to 10 steps: `id`, `title`, `prompt` |

## Writing the hidden tests

- They talk HTTP through [`_lib/client.mjs`](_lib/client.mjs) and never read the
  repository, so the same file grades a dependency-free Node application and a
  Praxis project.
- They assert the contract: status codes and the fields the contract names.
  Never an error-envelope shape beyond `{ "error": … }`, never a folder layout,
  never a dependency.
- Each test signs up its own user, so tests do not interfere and a per-user
  limit in one test cannot fail another.
- The agent never sees them: the runner mounts the repository only, and the
  grader runs the tests from this folder.

## Writing the solutions

A solution is an overlay (see [`../runner/src/overlay.mjs`](../runner/src/overlay.mjs)):
`files/**` is copied into the repository and `apply.mjs` makes the edits a copy
cannot — mounting a module at an anchor, adding a setting, seeding a bug. The
helpers refuse to guess: a missing anchor or a snippet that is not there is an
error, not a silent no-op.

**The broken solution is applied on top of its reference**, so it holds only the
defect. Keep it small, keep it plausible, and make sure it still builds: a
broken solution that fails to compile proves nothing about the grader.

A sequence's reference is cumulative — the state the repository is in after the
last step — because a dry run replays it once instead of step by step. An agent
run still goes step by step, one session each.

## Held-out tasks

Four of the thirteen are held out (`heldOut: true`): they exist so there is
evidence that was never used while building Praxis.

- Develop against `node ../runner/bin/tasks.mjs --held-out exclude`.
- The pilot scores the whole set once; the held-out results are reported
  separately.
- The strongest held-out task is one **written by someone other than the
  owner**: someone who did not build Praxis, cannot aim a task at its strengths,
  and writes their own hidden tests. The four here were written by the owner,
  which is recorded in `author`. A reviewer adding one or two of their own is
  the next thing this set needs.
