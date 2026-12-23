<!-- construct-placeholder: temporary content, replace before release -->

# Output: what the user reads

One visual language for every message in a run, then the template for each moment. A user who
has seen one swarm can read any other at a glance: same header, same rail, same IDs, same words
for the same states.

## Contents

1. The visual language
2. The plan card (and the Solo card)
3. Replies to the card
4. Explain
5. The status board and event lines
6. Reports
7. The offers

## 1. The visual language

**Header line.** Every message after the acknowledgement starts with it, in this exact form:

```
**/swarm** · <the goal, three to eight words, the same in every message of the run> · <phase>
```

`<phase>` is the current phase name from the rail, or `Updated plan`, `Paused`, `Done`,
`Not done`, `Stopped`.

**Phase rail**, on the next line. The phases come from the workflow ([workflows.md](workflows.md) §2):

```
Plan ✓ · Build ● · Verify ○ · Fix ○ · Deliver ○
```

`✓` done · `●` now · `○` to come · `–` skipped (shown as `Fix –`) · `✗` failed or stopped here.
A board, the report and an updated card carry the rail; single event lines do not. `–` is also
the one mark for an empty cell, in every table and in the ledger.

**Names.** Agents by roster ID. On first mention in a message, ID and approach or part
(`O2 · calculator first`); after that, the ID alone (`O2`). Letters never reach the user during
the run; afterwards they appear only in the record's letter key and raw verdicts.
Verifiers by ID and method once (`V1 uses it as a freelancer would`).

**Status words**, and only these, for every workflow: agents `queued` · `working` · `back` ·
`re-running` · `dropped` · `stopped`; candidates, ideas and findings `in the running` · `out` ·
`leads` · `winner`; flaws `open` · `fixing` · `fixed` · `not fixed`; steps `skipped` · `merged`.

**Numbers, not adjectives.** `3 of 3 checks`, `24.0 / 30`, `11 min`, `47 of 48 tests`. Scores with
one decimal. Durations in whole minutes. Never "almost done", "great", "robust".

**Line breaks.** Terminal markdown joins consecutive lines into one paragraph, so every line in
these templates is its own paragraph, with a blank line between, as shown. Only table rows and
list items sit on consecutive lines.

**Form.** Bold labels, never `#` headers. At most two tables in a message, except the report
(scorecard and changes). No emojis. Code formatting only for commands, paths, branches and
identifiers. Calm, plain, the user's own words.

**Machinery stays below the surface:** "private copy of your repo", "your checks", "owners",
"verifiers". Never "worktree", "subagent", tool names, SHAs or `.swarm/` paths, with two
exceptions the user needs: the **Undo** command and the **Run record** path in the report.

## 2. The plan card

One screen: about 20 lines of content, each its own paragraph. Fill every `<...>`; drop any line with nothing to say.

```
**/swarm** · <the goal, three to eight words> · Plan

Plan ● · <phase> ○ · <phase> ○ · <phase> ○ · <phase> ○

**Outcome:** <one finished, tested thing> on `<branch>`, <chosen from three real directions / built in N parts that fit / ...>.

**Recommended: <Workflow>.** <One sentence: why this gives the best result here.>

**Flow:** <the workflow's flow line, filled: "3 owners in parallel → your checks on each → 2 blind verifiers → the winner fixes what they prove → merge → your checks again">

**Team**

| | Owns | Approach |
|---|---|---|
| O1 | <a full version / a part / a question / a failure mode> | <the approach, in plain words> |
| O2 | ... | ... |
| V1 · V2 | blind scoring | V1 <uses it as your user would> · V2 <tries to break it> |

**Done means** · the full 1, 3 and 5 anchors go into every brief

| | Weight | Scores 5 when |
|---|---|---|
| Your checks: `<command>` · `<command>` · `<route>` responds | must pass | every one exits cleanly, run by me on every version |
| <criterion> | x3 | <the 5 anchor, observable> |
| <criterion> | x2 | <...> |
| <criterion> | x1 | <...> |

**Cost:** <N> agent runs (<N+1> if the verifiers split; a failed agent is re-run once, and counted) · about <X to Y>x doing it alone · roughly <A to B> min (<phase> ~<m> · <phase> ~<m> · ...). <Cap line at 5x or more.>

**Assuming:** <what is included, what is off limits, where the result lands>

**Questions:** 1. <question>? Default: <default>. 2. <...>

**Other ways:** <Alternative> (<cost>): <gain / give up> · <Alternative> (<cost>): <gain / give up>. Say **explain** for the trade-offs.

**Run it?** yes takes the defaults · or answer, "go leaner", "explain", or change anything
```

The cap line: `On a usage-capped plan, this is a large share of one 5-hour window.`

**The Solo card**, for a borderline goal (small but not trivial):

```
**/swarm** · <the goal, three to eight words> · Plan

**Recommended: Solo.** <Why a team would not do better here, one sentence.> I'll <what you will do>, then run <must-pass commands>.

**Cost:** no agents, about 1x. **Other way:** Solo, checked (about 2x): a fresh verifier tries to break it before I hand it over.

**Run it?** yes · swarm anyway
```

## 3. Replies to the card

| The user says | You do |
|---|---|
| yes, go, ok | G1 passes. Start step 4; the defaults of any questions stand. The launch board is the next thing they see. |
| answers a question | Apply the answer. If it changes the workflow or cost, reprint the card; otherwise start. |
| go leaner | The next-smaller workflow that still verifies (Explorers 3 to 2 owners, Explorers to Solo checked, fewer slices). Reprint the card. |
| explain | §4, then wait. |
| any change | Apply it, reprint, ask again. |
| swarm anyway (after Solo or a trivial fix) | The best real swarm for the goal, as a full card. |
| no, stop | `Stopped. Nothing ran.` |

A reprinted card has the phase `Updated plan` and marks each changed line `(was: ...)`.

## 4. Explain

Three rows, the recommendation first, every cell about this goal. Take the rows from
[workflows.md](workflows.md) §5.

```
**/swarm** · <goal> · Plan

| | What you'd get | Where it's weak | Cost |
|---|---|---|---|
| **<Recommended>** (recommended) | <...> | <...> | <...> |
| <Alternative> | <...> | <...> | <...> |
| <Alternative> | <...> | <...> | <...> |

I'd still pick <Workflow> because <the reason, grounded in this goal>. Run it?
```

If one fact about the goal would flip the choice, add it before the last line: "If you already
know <x>, <alternative> gets the same result for <cost>."

## 5. The status board and event lines

**Boards** are printed at four moments: launch, the start of verification, the start of the fix
round, and on "status". Each is the header, the rail, one table from the ledger, one line.

Launch (Build):

```
**/swarm** · Ledgerly's pricing page · Build

Plan ✓ · Build ● · Verify ○ · Fix ○ · Deliver ○

| | Owns | Status | Your checks |
|---|---|---|---|
| O1 · comparison first | full page | working | – |
| O2 · calculator first | full page | working | – |
| O3 · outcome first | full page | working | – |

3 owners running in parallel, each in a private copy of your repo. One line from me as each finishes.
```

Verify:

```
**/swarm** · Ledgerly's pricing page · Verify

Plan ✓ · Build ✓ · Verify ● · Fix ○ · Deliver ○

| | Status | Your checks | Time |
|---|---|---|---|
| O1 · comparison first | in the running | 3 of 3 | 14 min |
| O2 · calculator first | in the running | 3 of 3 | 11 min |
| O3 · outcome first | out | `pnpm test` 47 of 48 | 16 min |

Verifying blind: V1 uses each version as a freelancer would, V2 tries to break it; each sees them as letters in its own order.
```

Fix (the leaderboard; scores are the blind verdicts, averaged across verifiers):

```
**/swarm** · Ledgerly's pricing page · Fix

Plan ✓ · Build ✓ · Verify ✓ · Fix ● · Deliver ○

| | Score | Proven flaws | Best part |
|---|---|---|---|
| **O2 · calculator first** | **24.0 / 30** | 2 | the one-line reason under the plan |
| O1 · comparison first | 22.0 / 30 | 0 | the FAQ |

O2 leads. Fixing F1 and F2 and bringing in O1's FAQ, then R1 re-checks.
```

Other workflows use their own columns: Research `Question · Status · Claims · Sources`;
Review `Failure mode · Status · Findings`; Sprint `Starting point · Status · Ideas`; Slices
`Part · Files · Status · Your checks`.

**Event lines**, between boards, one per event, no header:

| Event | Line |
|---|---|
| Back, checks pass | `**O2** back (11 min): your checks pass on its copy, 3 of 3. 1 of 3 in.` |
| Back, checks fail | ``**O3** back (16 min): `pnpm test` fails on its copy, 47 of 48: out. 3 of 3 in.`` |
| Claim was wrong | `**O3** reported its tests passing; on its copy 1 of 48 fails. Noted in the record.` |
| Re-run | `**O3** stopped early (<reason>). Re-running it once with that fixed.` |
| Dropped | `**O3** failed twice: dropped. Continuing with 2 versions.` |
| Verifier back | `**V1** back: scored 2 versions on 3 criteria, every score with evidence. 1 of 2 in.` |
| Split | `V1 and V2 split on "<criterion>" for O2 (5 vs 3). Checking it myself.` / `... T1 will decide.` |
| Settled | `Checked "<criterion>" on O2 myself: <what I saw>. Scored 4.` |
| Fix back | `**O2** back from the fix round: F1 fixed, F2 fixed, FAQ in. Your checks pass, 3 of 3.` |
| Re-check | `**R1** confirms F1 and F2 fixed; nothing scores lower.` |
| Merging | `Merging O2 into your working tree and re-running your checks there.` |
| Paused | `Paused: <what changed>.` then the updated card. |

## 6. Reports

The first two lines carry the result. Scores are the blind verdicts before the fix round,
averaged across verifiers, one decimal. Leave out any line with nothing to say. Every line here
is backed by a file in the record ([record.md](record.md)).

### Code (Explorers, Slices)

```
**/swarm** · <goal> · Done

Plan ✓ · Build ✓ · Verify ✓ · Fix ✓ · Deliver ✓

**Done.** <What now exists>, on `<branch>` as uncommitted changes next to yours, ready for review.

**Why this one:** <the deciding difference, in done-means terms>.

**Scorecard** · blind, before the fix, averaged over <n> verifiers

| | Your checks | <Criterion> x3 | <Criterion> x2 | <Criterion> x1 | Score |
|---|---|---|---|---|---|
| **O2 · <approach>** · winner | pass | 4.0 | 3.5 | 5.0 | **24.0 / 30** |
| O1 · <approach> | pass | 3.0 | 4.5 | 4.0 | 22.0 / 30 |
| O3 · <approach> | fail: `<command>` | | | | out |

**What changed** · <n> files, +<added> −<removed>

| File | Change |
|---|---|
| `<path>` | <new / edited: what it does now, in a few words> |
| ... | ... |

**Gates:** G1 approved ✓ · G2 your checks on every version ✓ · G3 blind verdict, 2 of 2 verifiers ✓ · G4 fixes re-checked ✓ · G5 your checks in your tree ✓

**Decided by:** <the rule that decided: "total score, 25.5 vs 21.0" / "near tie (24.0 vs 22.0, within 10 percent); higher on <top criterion>, 4.0 vs 3.0">.

**Fixed before delivery:** F1 <flaw closed> · F2 <...>.  **Borrowed:** <part>, from O1.

**Worth knowing:** 1. <the weakest remaining part> 2. <the strongest dissent or a runner-up idea worth keeping>

**Your own work:** <what the result changed in the user's uncommitted work>. Omit if nothing.

**Needs you:** <conflicted files, migrations not run, follow-ups; or "nothing">.

**Undo:** `git apply -R <patch path>`

**Run record:** `<REPO>/.swarm/<RUN>/REPORT.md` (every brief, return, check log and verdict)

**Used:** <n> agent runs (planned <n>) · about <x>x doing it alone · <m> min (planned <A to B>).

Clean up the private copies and swarm branches? · Save this team for next time?
```

**Column headers** may shorten a criterion to two or three of its own words (`Picks fast x3`).

**Scorecard order:** the winner first, then the rest by score, the candidates that are `out`
last. When the near-tie rule picks a lower total, the winner still comes first.

**What changed**: from `git diff --stat` of the merge (worktrees §7); at most 6 rows, the most
important first, then `| and <n> more | <kind of change> |`.

**Slices**: the scorecard becomes one row per part (`| O1 · <part> | <files> | your checks | fixed |`),
then one score row for the integrated whole; **Why this one** becomes **How it fits:** with the
contract in one line. No **Undo** line after a file-by-file merge.

**Solo, checked**: the header and rail, the first line, then **How:** (one line), **Checked:**,
**Fresh-eyes check:** <what V1 proved and what was fixed>, **Gates**, **Undo** if any, **Used**.

### Ideas (Sprint)

```
**/swarm** · <goal> · Done

Plan ✓ · Ideate ✓ · Score ✓ · Sharpen ✓

**Done.** The 3 strongest of <N> ideas, scored blind, each with a test you can run this week.

| | Idea | Score | Cheapest test |
|---|---|---|---|
| 1 | **<Idea>**: <what it is, for whom> | <x> / <max> | <test, cost, time> |
| 2 | ... | ... | ... |
| 3 | ... | ... | ... |

1. **<Idea>.** Strongest objection: <...>. Answer: <...>.
2. ...
3. ...

**Why these three:** <what separated them>. **Also scored well:** <two runners-up>.

**Gates:** G1 ✓ · G2 every idea complete ✓ · G3 blind verdict, 2 of 2 verifiers ✓ · G4 – · G5 delivered here ✓

**Run record:** `<path>` (all <N> ideas, scored) · **Used:** <n> agent runs (planned <n>) · about <x>x · <m> min.
```

### Research

```
**/swarm** · <goal> · Done

Plan ✓ · Research ✓ · Fact-check ✓ · Write ✓

**Done.** <The answer in one sentence; yes or no first for a decision.>

**Why:** <the deciding reason, with its source>.

**What we found**

- <finding> [source](url)
- ... (3 to 5)

**Fact-checked:** <n> claims the answer rests on · <n> held · <n> corrected · <n> unverifiable, left out.

**Would change the answer:** <the open risk>.

**Gates:** G1 ✓ · G2 every claim sourced ✓ · G3 fact-check ✓ · G4 corrections re-sourced ✓ · G5 delivered ✓

**Run record:** `<path>` (full write-up and every source) · **Used:** <n> agent runs (planned <n>) · about <x>x · <m> min.
```

### Review

```
**/swarm** · <goal> · Done

Plan ✓ · Hunt ✓ · Disprove ✓ · Report ✓

**Done.** <n> problems survived a disprove pass; <the worst, in a few words> first.

| | Severity | Where | What breaks, for whom | Smallest fix |
|---|---|---|---|---|
| 1 | high | `<file:line>` | <...> | <...> |

**Dismissed:** <n> findings disproved. **Not covered:** <failure modes nobody owned>.

**Gates:** G1 ✓ · G2 every finding has proof ✓ · G3 disprove pass ✓ · G4 – · G5 delivered here ✓

**Run record:** `<path>` (every finding, its proof and the disprove verdict) · **Used:** <n> agent runs (planned <n>) · about <x>x · <m> min.

Want these fixed? I'll show a plan first.
```

### When it did not work

```
**/swarm** · <goal> · Not done

Plan ✓ · Build ✓ · Verify ✗ · Fix ○ · Deliver ○

**Not done.** None of the <n> versions passes <the must-pass command>. Nothing was merged; your files are as you left them.

**Closest:** O2 · <approach>: passes <what>, fails <what>, because <why>.

**What I'd do next:** <one step and its cost>.

**Gates:** G1 ✓ · G2 ✗ 0 of <n> versions · G3 ○ · G4 ○ · G5 ○

**Run record:** `<path>` · **Used:** <n> agent runs (planned <n>) · about <x>x · <m> min.

Keep the private copies for now, or clean up?
```

### When it was stopped

```
**/swarm** · <goal> · Stopped

Plan ✓ · Build ✗ · Verify ○ · Fix ○ · Deliver ○

**Stopped** at <phase>, as you asked. <n> agents stopped; nothing was merged; your files are as you left them.

**What exists:** <each candidate or part that came back, with its checks>, in private copies.

**Gates:** <as far as they got>

**Run record:** `<path>` (written as far as the run got) · **Used:** <n> agent runs (planned <n>) · <m> min.

Keep the private copies for now, or clean up?
```

## 7. The offers

On one line at the end of the report, each answerable in one word:
`Clean up the private copies and swarm branches? · Save this team for next time?`

- Cleanup yes: `Cleaned up: removed <n> private copies and <n> swarm branches. Your files, the merged result and the run record are untouched.`
- Cleanup no: `Kept. Say "clean up the swarm" any time, or run this later:` then the
  [worktrees.md](worktrees.md) §9 block with the values filled in.
- Save yes: `Saved as .claude/swarms/<name>.md; next time /swarm starts from it for <kind of goal>. It shows as a new file in git: commit it to share the team with whoever works on this repo.`

Offer to save only when the run worked; offer cleanup only when there is something to clean.
If your session has a tool that publishes a page, add a third offer, `Share the run record as a
page?`, and on yes publish `REPORT.md` as it is, private to the user.
