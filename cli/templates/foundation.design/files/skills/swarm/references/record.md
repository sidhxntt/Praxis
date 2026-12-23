<!-- construct-placeholder: temporary content, replace before release -->

# The run record

Everything a run decides or proves is written down as it happens, in one folder, so that the
lead never loses its place (even after a context summary) and every line of the report can be
traced to its evidence. The folder is excluded from git locally ([worktrees.md](worktrees.md) §2)
and survives cleanup.

## Contents

1. The ledger
2. The record folder
3. REPORT.md
4. Rules

## 1. The ledger

`.swarm/<RUN>/ledger.md` is the state of the run. Write it at step 4 (for a non-code run, the
moment the user says yes) and update it after every event: a launch, a return, a check, a
verdict, a decision. Keep it short; it is a form, not a diary. After a context summary, read it
before anything else and continue from the first unticked step.

```
# Swarm <RUN> · <the goal, three to eight words>

Goal: <the user's words>
Workflow: <Workflow> · phases: <Plan · Build · Verify · Fix · Deliver>
Approved: <HH:MM> · planned <n> agent runs · about <X to Y>x · <A to B> min
REPO: <absolute path>   Branch: <branch at preflight>   Created git: no
SNAP: <full sha>        Contract: <sha or –>           Pre-fix: <sha or –>
Install: <command>      Chrome: <path or "browser tools">
Done means: see plan.md (never edited after launch)

## Roster
| ID | Agent ref | Owns | Approach | Port | Copy | Status | Your checks | Back |
|---|---|---|---|---|---|---|---|---|
| O1 | <name or id> | full page | comparison first | 4101 | <path> | back | 3 of 3 | 14:23 |
| O2 | ... |
| V1 | ... | blind scoring | uses it as its user would | – | – | back | – | 14:41 |

## Letter key (never shown to verifiers, nor to the user during the run)
V1: A=O2 · B=O1        V2: A=O1 · B=O2

## Scores (filled at step 7)
| | <C1> x3 | <C2> x2 | <C3> x1 | Total |
|---|---|---|---|---|
| O2 | V1 5 · V2 3 → 4 (lead) | ... | ... | 24.0 |

## Flaws
F1 <flaw> · proof: <how> · found by V<k> or the lead · status: open / fixed / not fixed
F2 ...

## Gates
- [ ] G1 Approved   - [ ] G2 Your checks   - [ ] G3 Blind verdict   - [ ] G4 Re-checked   - [ ] G5 Your tree

## Steps
- [ ] 1 Understood ... (the checklist from SKILL.md)

## Incidents
<HH:MM> <what happened> → <what you did>

## Events
<HH:MM> launched O1 O2 O3
<HH:MM> O2 back · checks 3 of 3
```

Times come from `date +%H:%M`, printed at the end of a command you are already running (the
collect block does it). Never run a command just for the time.

## 2. The record folder

```
.swarm/<RUN>/
  ledger.md            the state of the run (§1)
  plan.md              the card as approved, then any updated card below it with its time
  briefs/O1.md …       every brief exactly as sent (V1.md, R1.md, T1.md too)
  checks/O1-build.txt  must-pass output, one file per candidate and command:
                       <ID>-<cmd>.txt at G2, <ID>-<cmd>-fix.txt after the fix round,
                       tree-<cmd>.txt at G5; never overwrite one
  verdicts/V1.md       each verifier's report as returned, letters and all
  returns/O1.md        each owner's report as returned (Delivered · Checked · Decisions · Weakest part · Confidence)
  REPORT.md            the run record (§3), written at step 10
```

Plus, while the run is live: `blind/` (text candidates for verifiers), `contract/` and `whole/`
(Slices copies), temp files. Cleanup removes those; the files above stay.

- **briefs/**: write the brief with your file tool, then send the same text as the prompt.
- **checks/**: never retype output; redirect it: `cd "<COPY>" && <command> > "<REPO>/.swarm/<RUN>/checks/O2-test.txt" 2>&1; echo "exit $?"; tail -20 "<REPO>/.swarm/<RUN>/checks/O2-test.txt"`.
- **returns/ and verdicts/**: paste the agent's final message as it came back; don't edit it.
- **Non-code outputs** (Research write-ups, Sprint idea lists) go in `out/` and are linked from `REPORT.md`.

## 3. REPORT.md

Written at step 10 from the ledger and the files, before you post the report. The chat report is
its top section; the rest is the evidence, for the user, a reviewer or a future run.

```
# Swarm run <RUN>: <the goal, three to eight words>

<date> · <Workflow> · <n> agent runs (planned <n>) · <m> min (planned <A to B>) · result: Done / Not done / Stopped at <phase>

## Summary
<The chat report from **Done.** down to **Used:**, as posted.>

## The plan, as approved
<plan.md, and below it any updated card with what changed and why.>

## Team
| ID | Owns | Approach | Brief | Time | Result |
|---|---|---|---|---|---|
| O1 | ... | ... | [briefs/O1.md](briefs/O1.md) | 14 min | in the running · 22.0 |

## Build: claims against checks
| | Claimed | Your checks | Log |
|---|---|---|---|
| O3 | tests pass | `pnpm test` 47 of 48 | [checks/O3-test.txt](checks/O3-test.txt) |
<Then per owner, its three decisions and its weakest part, from returns/, one line each.>

## Verification
Methods: V1 <method> · V2 <method>. Letter key: <from the ledger>.
<Per verifier, its score table translated back to owner IDs, with each score's evidence in a
few words, and a link to verdicts/V<k>.md.>
Splits: <criterion, candidate, both scores, how settled: your re-run (what you saw) or T1>.
Decision: <per candidate: sum of score x weight per verifier, averaged; the rule that decided;
near-tie rule if used>.

## Fix round
| | Flaw | Proof | Result |
|---|---|---|---|
| F1 | ... | ... | fixed: R1 reproduced the original steps, now holds |
Borrowed: <part, from whom, where it landed>. Re-scored: <criterion: before → after>.

## Delivery
Merge: <applied all / file by file: list>. Your checks in your tree: <command → result>, logs in checks/.
Undo: `git apply -R <patch>`. Copies parked at: <path>; cleaned up: <yes / no>.

## Incidents
<From the ledger, or "none".>

## Timeline
<From the ledger's Events.>
```

## 4. Rules

- The record is evidence, not prose: copy and link, don't paraphrase what an agent said.
- Never write secrets into it: env files are copied, never printed; redact a key that shows up in a log before saving.
- It never goes into the user's tree or a commit; on "save this team", only the team file goes to `.claude/swarms/`.
- If the run stops early, write `REPORT.md` as far as the run got, with the result `Stopped at <phase>`, and post the Stopped report ([output.md](output.md) §6).
