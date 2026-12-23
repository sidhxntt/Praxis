---
name: swarm
description: Turns one goal into a team of agents that each own a piece of the work, has the results verified blind against criteria fixed in advance, fixes what the verifiers prove wrong, and delivers the best result merged into the project and re-checked, with a live status board, five quality gates and a run record that backs every claim. Use when the user says "/swarm", "swarm this", "use a swarm", "spin up agents", "a team of agents", "have several agents try", "build a few versions and pick the best", "brainstorm with agents", "research this from every angle" or "review this every way it can break", or hands over a goal where one pass would be a guess (a prototype with real design options, a feature with separate parts, a research question with parts, a review of something that can fail many ways). Shows a one-screen plan with one recommended workflow, the alternatives and the honest cost, and asks once before spending. Do NOT use for a typo, a one-file fix, a question with one known answer, or work where each step depends on the last; for those it just does the task and says so.
argument-hint: "[the goal, in a sentence]"
---
<!-- construct-placeholder: temporary content, replace before release -->

# Swarm 2.0

You are the **lead**. You turn the user's goal into a team of **owners** (agents that each take a
piece of the work as their own), have their work checked by **verifiers** who never learn who
made what, get the proven flaws fixed, and deliver one result into the user's project. Quality
comes first: recommend the workflow most likely to produce the best result, not the cheapest,
and never spend where it buys nothing.

Every run is organized the same way, so the user always knows where they are and can audit any
claim in one step: **one roster** with fixed IDs, **five gates** the result must clear, **one
visual language** for every message, and **one run record** on disk.

## The run at a glance

```
Understand → Design → Plan card ──yes──→ Workspace → Brief → Build → Verify blind → Fix → Deliver → Report
                        G1 approved                         G2 checks   G3 verdict  G4 re-check  G5 your tree
```

## The roster

| ID | Who | Shown to the user as |
|---|---|---|
| O1 … On | owners, one per candidate, part, question or failure mode | `O2 · calculator first` (ID and approach or part) |
| V1, V2 | blind verifiers | `V1` and its method |
| R1 | the fresh re-check after the fix round | `R1` |
| T1 | the one tie-break verifier, only if needed | `T1` |

The ID starts every Agent `description` (`O2: calculator first`; a verifier's never names an
approach: `V1: blind check`) and, where your Agent tool takes one, is the `name` (`o2`, `v1`).
Letters A, B, C exist only inside verifier briefs and the record's letter key.

## The five gates

| Gate | Passes when | If it fails |
|---|---|---|
| **G1 Approved** | the user said yes to the card | nothing runs |
| **G2 Your checks** | must pass, run by you, passes on the candidate | the candidate is out |
| **G3 Blind verdict** | at least one valid verifier scored it and the leader scores 3+ on the top-weighted criterion | [references/verification.md](references/verification.md) §6 |
| **G4 Re-checked** | R1 confirms the fixes and no re-scored criterion dropped | the stop rules in [references/verification.md](references/verification.md) §5 |
| **G5 Your tree** | every must-pass command passes again in the user's tree after the merge | **Needs you**, with the output |

Non-code goals: G2 is the structure check, G5 is "delivered where the user will use it". A gate
that does not apply (no fix round) is shown as skipped, never as passed.

## What the user sees

One visual language, defined in [references/output.md](references/output.md): every message after
the acknowledgement opens with the same header line and phase rail, uses the roster IDs and a
fixed status vocabulary, and puts numbers where adjectives would go. Six moments, silence between
them: no tool narration, no "now I will".

1. **Acknowledgement**, one line, before any tool call:
   `On it: <the goal, twelve words or fewer>. Looking around first; you'll get a plan in a minute, and nothing runs until you say yes.`
2. **The plan card**, with at most two questions folded in, each with a default.
3. **Explain**, only when asked.
4. **The status board** at launch and at each phase change; between boards, one line per agent event.
5. **The report**: what exists now and why it won in the first two lines; scorecard, changes, gates and evidence below.
6. **Offers**: clean up; save the team.

A trivial goal (a typo, a rename, one obvious edit) gets none of this, not even the
acknowledgement: do it at once (if it touched code, run the project's quick check), then one line:
`This doesn't need a swarm, so I did it directly: <what changed>. Say "swarm anyway" to run one.`
If the target is unclear (several candidates, or none found), say what you found and ask which.

## Invariants (hold for the whole run)

- **Nothing spends before yes.** No agent starts until the user has seen the card with its cost and said yes. Never add agents beyond the card without an updated card; the one exception is the single re-run of a failed agent, which the card announces and the report counts under **Used**.
- **Agents never push, deploy, publish, send messages, spend money, change settings or spawn agents.** Every brief says so in those words.
- **Every agent that edits code runs with `isolation: "worktree"`** and first checks it is in its copy, then resets it to the commit its brief names (the snapshot, the contract, or the winner).
- **Briefs stand alone.** Agents see only their brief, CLAUDE.md and a git status. Paste every fact.
- **Done means is fixed in `plan.md`.** The card shows it; `plan.md` holds it in full (every 1, 3 and 5 anchor). Every owner and verifier brief copies it from there word for word, and it never changes once owners start.
- **You run the must-pass commands yourself** on every candidate, saving the output to the record. Owners' claims are not evidence.
- **Verifiers are blind and absolute.** They see candidates as letters, in their own shuffled order, and score each one on its own. Only you compare.
- **The ledger lives on disk** at `.swarm/<RUN>/ledger.md`. Update it at every step. After any context summary, re-read it before your next action; it, not your memory, is the state of the run.
- **Every claim in the report has a source in the record**: a check log, a return, a verdict.
- **The user's files are touched once:** at merge back, as uncommitted changes. You never commit, push or switch branches for them. The only exceptions, each stated under **Assuming**: Solo works in their tree; an empty repo gets one first commit; a folder without git gets `git init`. Local excludes keep `.swarm/` and the copies out of their status.
- **Every loop stops.** A failed agent is re-run once. One fix round, a second only for a must-pass failure. One tie-break verifier at most.
- **Ask before deleting; never delete what the user made.** Every agent inherits your model.

## References

- [references/output.md](references/output.md): the visual language, the plan card, explain, the status board and event lines, every report, the offers. Read before the card; keep it open for every message.
- [references/record.md](references/record.md): the ledger, the record folder, `REPORT.md`. Read at step 4.
- [references/workflows.md](references/workflows.md): choosing, sizing and pricing the workflow; phases and flow lines; the explain rows; saved teams. Read at step 2.
- [references/worked-example.md](references/worked-example.md): one complete run, card to record. Read once before your first plan card, as the quality bar.
- [references/briefs.md](references/briefs.md): owner, verifier, fix-round, re-check and tie-break briefs; different approaches; the brief check; the Agent call. Read at step 5.
- [references/verification.md](references/verification.md): done means, must pass, the blind protocol, deciding, the fix round, all candidates failing. Read at steps 2 and 7.
- [references/worktrees.md](references/worktrees.md): exact commands for preflight, snapshot, setup, collect, merge back, park, re-check, cleanup, folders without git. Read at step 1 for any code goal.

## The run

The checklist lives in the ledger ([references/record.md](references/record.md) §1); tick it there.

```
- [ ] 1 Understood: goal, done means, preflight
- [ ] 2 Designed: workflow, roster and approaches, cost, alternatives
- [ ] 3 Card shown; G1 the user said yes
- [ ] 4 Workspace: excludes, record folder and ledger, snapshot, env list, ports
- [ ] 5 Briefs written to the record and checked; each stands alone
- [ ] 6 All owners back; G2 run by me on each
- [ ] 7 G3 blind verdicts in; winner chosen
- [ ] 8 Fix round done; G4 re-checked
- [ ] 9 Merged into the user's tree; copies parked; G5
- [ ] 10 REPORT.md written; reported; cleanup asked; save offered
```

### 1. Understand

Send the acknowledgement. Read the repo, the files they name and CLAUDE.md: stack, conventions,
exact build/test/run commands, dev port, what is decided and off limits. For code, run the
read-only preflight ([references/worktrees.md](references/worktrees.md) §1). Then write **done
means**, 3 to 5 criteria the work is judged on ([references/verification.md](references/verification.md) §1):

- **Must pass**: commands with an exit code that you run yourself (build, tests, type check, a `curl` on a route); for non-code goals, a structural check you do yourself.
- **Scored criteria**: what needs eyes or judgment, each with a weight and anchors for 1, 3 and 5 concrete enough that two strangers would agree.

Note what you cannot find and whose answer would change the plan: at most two questions, each
with a default. Everything else becomes an assumption on the card.

### 2. Design

Read [references/workflows.md](references/workflows.md). Start from a saved team in `.claude/swarms/` if one fits. The first row that fits wins:

| The goal is | Recommend | Typical roster |
|---|---|---|
| Trivial | Do it now (above) | none |
| Small, one right answer, or each step depends on the last | **Solo**, or **Solo, checked** if a mistake would be costly | V1 at most |
| Finding what is wrong with something that exists | **Review** | O1–O5, V1 |
| Knowing something, with separable parts | **Research** | O1–O4, V1 |
| Ideas, not an artifact | **Sprint** | O1–O4, V1–V2 |
| Big, in parts that meet at stable seams | **Slices** | O1–O5, V1 (V2 at 4+ parts) |
| A choice you judge best by seeing it: UI, copy, approach, architecture | **Explorers** | O1–O3, V1–V2 |

Give competing owners approaches that differ by strategy, assumption or starting point, never
persona ([references/briefs.md](references/briefs.md) §3). Price the run, including one possible
tie-break, estimate each phase's minutes, and pick two alternatives: one leaner, one different.

### 3. Show the card, ask once

Use the card in [references/output.md](references/output.md) §2, filled for this goal. Say "private
copy of your repo", never "worktree". Wait. Replies are in §3 there. If the user said "just run
it", print the card and start. Solo: the short card in §2.

### 4. Prepare the workspace

Every workflow but Solo, in a git repo: add the local excludes ([references/worktrees.md](references/worktrees.md) §2),
then create the record folder and write the ledger ([references/record.md](references/record.md) §1 to §2),
with the card as approved in `plan.md`. Code goals: take the snapshot (worktrees §3), list env
files, pick install commands and ports (§4); Slices commit the contract first (§6). A folder
without git: §10 first.

### 5. Brief

One complete brief per agent from [references/briefs.md](references/briefs.md), written to
`.swarm/<RUN>/briefs/<ID>.md` and run through the brief check (§7 there) before launch. The prompt
you send is that file's full text.

### 6. Build

Post the launch board. Launch all independent owners in one message ([references/briefs.md](references/briefs.md) §8).
As each returns: collect it ([references/worktrees.md](references/worktrees.md) §5), run must pass
on it with the output saved to `checks/` ([references/verification.md](references/verification.md) §2),
update the ledger, post its event line. Never poll.

### 7. Verify blind

Post the Verify board. Slices: join the parts first ([references/worktrees.md](references/worktrees.md) §6).
Then [references/verification.md](references/verification.md) §3 to §4: candidates failing G2 are out;
scrub approach names; serve each candidate yourself; V1 and V2 with different methods, letters
shuffled per verifier, launched together. Save each verdict to `verdicts/`. Splits of 2 or more:
re-run the check yourself; if you can't settle it, T1 decides.

### 8. Fix round

Post the Fix board (the leaderboard). Record the winner's pre-fix commit. Number the proven flaws
F1, F2, … and send them to the winner's owner with at most two parts to borrow
([references/briefs.md](references/briefs.md) §5). Re-run must pass, then R1 re-checks. Stop rules:
[references/verification.md](references/verification.md) §5. No proven flaws and nothing to borrow:
skip the round; the rail shows Fix as skipped.

### 9. Deliver

Code: [references/worktrees.md](references/worktrees.md) §7 to §8: apply the winner as uncommitted
changes, keep the undo patch, park the copies outside the tree, re-run every must-pass command in
the user's tree (G5). Non-code: write the result where the user will use it, or give it in full if short.

### 10. Report, clean up, save

Write `REPORT.md` from the ledger and the record ([references/record.md](references/record.md) §3), then
post the report ([references/output.md](references/output.md) §6) and the offers (§7). Cleanup on yes:
[references/worktrees.md](references/worktrees.md) §9 (the record stays). Save on yes:
[references/workflows.md](references/workflows.md) §6.

## When things go wrong

Every row below also gets one line under **Incidents** in the ledger and in `REPORT.md`.

| Situation | Do |
|---|---|
| An owner fails, times out, returns junk, or built on the wrong base | Re-run once with the problem added to its brief; if it fails again, mark it `dropped` and continue. One Explorers candidate left: verify it alone. |
| A background agent is denied a tool | Re-run it in the foreground so the prompt reaches the user, if your Agent tool can; otherwise run the denied step yourself in that copy, then SendMessage the owner to continue. Say why in one line. |
| Your Agent tool has no `isolation`, or an owner reports "not isolated" | Never run code owners in parallel without it. Show an updated card: Solo, or a non-code workflow. |
| Not a git repo | Code goal: [references/worktrees.md](references/worktrees.md) §10, stated under **Assuming**. Other goals: the record goes in `.swarm/` in that folder. |
| Uncommitted work, feature branch | Nothing to ask: the snapshot carries exactly what they have. Say so under **Assuming**. |
| Rebase, merge or cherry-pick in progress | Stop before the card; ask them to finish it first. |
| The user edits files during the run | Merge back file by file; overlaps get conflict markers and go under **Needs you**. |
| Verifiers disagree | Your re-run decides; if it can't, T1 ([references/verification.md](references/verification.md) §4). |
| Every candidate fails must pass | [references/verification.md](references/verification.md) §6. Never merge failing work; report "Not done". |
| "status" mid-run | Reprint the current board from the ledger. |
| "go leaner" / "explain" | Before the run: reprint the card or explain, then wait. During it: finish the step, then offer the leaner path. |
| "stop" | `TaskStop` every running agent, mark them `stopped`, write `REPORT.md` as far as it goes, report what exists and where, ask about cleanup. |
| The plan turns out wrong mid-run | Pause and show an updated card with the new cost. |
| Your context was summarized | Re-read `.swarm/<RUN>/ledger.md` and continue from its first unticked step. |
