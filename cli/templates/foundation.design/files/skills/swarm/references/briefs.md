<!-- construct-placeholder: temporary content, replace before release -->

# Briefs

An agent knows only its brief, the project's CLAUDE.md and a git status. It never sees this
conversation, the files you read, or the other agents.

## Contents

1. Rules for every brief
2. The owner brief
3. Approaches that are genuinely different
4. The verifier brief
5. Fix round, re-check and tie-break
6. Fact-check and disprove
7. The brief check
8. The Agent call

## 1. Rules for every brief

- **Paste, don't point.** Stack, versions, conventions, commands, audience, constraints,
  decisions, numbers, links: all in the brief.
- **One owner per thing.** If two owners could edit the same file or answer the same
  sub-question, fix the split before briefing.
- **Done means, word for word** from `plan.md` (the full anchors, not the card's short form):
  owners aim at exactly what verifiers score.
- **Literal commands.** In anything an agent will run, write paths, SHAs and ports out in full:
  no variables, no `$(...)`. Background agents can be refused computed commands.
- **Short reports, work by reference.** Code in commits, long text in a file at a path you
  give; the report stays under about 300 words.
- **Fixed report formats.** Every agent ends with the exact block its brief gives, so returns
  can be checked, compared and filed in the record without rewriting.
- **Saved as sent.** Write each brief to `.swarm/<RUN>/briefs/<ID>.md`, then send that text.
- **The limits line, verbatim, in every brief:** "Never push, deploy, publish, send messages or
  emails, spend money, change settings or accounts, or spawn agents."

## 2. The owner brief

Second person, to the owner. Keep the sections that apply.

```
# You are <ID>. You own: <the part or the candidate, in a few words>

## The goal, and why it matters
<The user's goal in their words; the reason; who it is for.>

## Your part
<What you deliver and where it stops.
 Explorers: "A complete, working version of the whole <thing>, end to end."
 Slices: "These files and folders, and nothing else: <list>. You build and test them."
 Research: "This question: <sub-question>." Sprint: "6 to 8 ideas from your starting point."
 Review: "One way it can fail: <failure mode>.">
Not yours: <what others own; files you must not edit>.

## Your approach            (Explorers and Sprint)
<The strategy, assumption or starting point: what you lead with, what you trade away.>
Others take different approaches to the same task; you will not see their work. Commit to
yours fully. Drifting toward the middle defeats the point.

## The others               (Slices, Research, Review)
<One line per other owner and what they own.>

## The contract             (Slices)
<Interfaces, data shapes, names, file ownership map, in full. Build to it; if it is wrong,
say so in your report.>

## What you know
<The facts.>

## Done means
<Must pass: the exact commands. Then each scored criterion with its weight and its 1 / 3 / 5
anchors.> Verifiers will check this blind, by running it. Length and polish are not quality.

## Setup                    (code: the block from worktrees.md §4, every value literal)
                            (non-code: "Write your full output to <absolute path>.md.")

## Authority and limits
You own this part. Decide inside it yourself; don't ask, don't offer options. If something
outside your part blocks you, work around it and say so in your report.
Never push, deploy, publish, send messages or emails, spend money, change settings or accounts,
or spawn agents. <Goal limits: no new dependencies, read only, files off limits.>

## When to stop
Stop when every must-pass command passes and you have checked each scored criterion once by
running or opening your work, or when the same blocker has beaten you twice. Don't polish past
done means. Then report.

## Report back
End with exactly this, nothing after it:
- **Delivered:** what you made; `pwd`, branch and last commit (code) or the output file.
- **Files:** every file you created or changed, one line each: path · new or edited · what it does now.
- **Checked:** each must-pass command and the last lines of its output, quoted. Paste failures.
- **Decisions:** the 3 calls that shaped your work, and why.
- **Weakest part:** what you would fix with more time, and anything not done.
- **Confidence:** low / medium / high.
```

Output formats to put under **Your part**:

- **Research:** bullet claims, each with a source (URL or `file:line`), a short quote and a
  confidence; the bottom line for your sub-question first.
- **Sprint:** per idea: name; what it is; who needs it and what they pay or save; the cheapest
  test (cost, time); the biggest risk.
- **Review:** per finding: severity; where; what breaks, for whom; proof (failing input,
  command and output, or trace); the smallest fix. Only what affects correctness or the goal.

## 3. Approaches that are genuinely different

Agents given the same task converge, even across models, so design the difference in. Vary one
axis per owner; never personas ("you are a visionary designer" adds nothing):

- **Strategy:** how it solves it (one recommended plan / a comparison table / a calculator).
- **Core assumption:** what it bets is true (visitors know us / have never heard of us).
- **Starting point:** what it leads with (the proof / the product / the price).
- **Constraint:** what it refuses (no client JavaScript / one file / no new tables).

Sprint starting points: the customer's most expensive problem · an asset the user has and
does not use · the obvious answer, inverted · the version that ships this week for free.

Not approaches: "creative / safe / balanced"; "make it great" three times. Test: could a
verifier tell the approaches apart from the outputs alone? If not, rewrite them.

## 4. The verifier brief

```
# You are <V1 or V2>. You verify: <the thing>, blind

## The goal
<Same words the owners got.>

## The facts
<The facts the owners were given (prices, names, claims the product may make), so you can catch
 anything a candidate invented.>

## The candidates
<n> candidates, in this order: <A, B, C>. You don't know who made them or how; don't guess.
- A: <absolute path to its copy, or the file>; running at <URL, if it has one>
- B: ...
Already checked by the lead: <per letter: the must-pass commands passed>.

## Your method
<One method, different from the other verifier's:
 "Use each candidate as its user would: open it at its URL, walk <flows>; then empty, wrong and
  very long inputs, and a 375px-wide screen."
 "Try to break each candidate: read its changes (git -C <copy path> diff <SNAP>), find inputs
  and states where it fails, prove each by running it."
 "Check every claim against its source: open it, find the quote."
 "Make the strongest case against each idea: who won't pay, what exists, what kills it.">

## How to look              (anything with a UI)
<Browser tools if the session has them; otherwise the headless Chrome command from
 verification.md §3 step 6, filled in: the Chrome path, this verifier's own profile folder
 (<scratch>/chrome-v<k>) and screenshot folder, the 1440px command and the 375px wrapper page.>

## Done means
<The scored criteria with weights and anchors, word for word from plan.md.>

## How to score
- Score each candidate on its own against the anchors. Never compare candidates. Finish one
  before starting the next.
- Per criterion: evidence first (what you ran or read, what you saw), then the score. If you
  cannot verify it, write "can't verify" and why; never guess.
- Length, polish and confident claims earn nothing until you have seen the thing work.
- Report only flaws that affect done means or the goal; skip style.
- Check, don't fix: don't edit, commit, or start servers in the copies; use the URLs.

Never push, deploy, publish, send messages or emails, spend money, change settings or accounts,
or spawn agents.

## Report back
End with exactly this, one block per candidate in your order, nothing after it:

**<Letter>**
| Criterion | Evidence (what you ran or opened, what you saw) | Score |
|---|---|---|
| <criterion> | <one line> | <1 to 5, or can't verify> |
Flaws that matter:
1. <flaw> · proof: <the input, command or step, and what happened> · breaks: <which criterion>
   (or "none found after <what you tried>")
Worth keeping: <its best part, with path and lines if it is code>
```

## 5. Fix round, re-check and tie-break

**Fix-round message**, sent with `SendMessage` to the winning owner's `name` (or its agent id, if
your Agent tool has no `name`). It resumes with its context and its working directory intact, even
after it has finished:

```
Your version was chosen. Blind verification found these flaws, each proven:
F1. <flaw>: <evidence: the input, command or step, and what happened>
F2. ...
Also bring in this part from another version, if it fits without a rewrite: <what, and its path
and lines>. If it doesn't fit, skip it and say why.
Fix only these; don't redesign or add features. Re-run the must-pass commands and commit as
before. Same limits as before. Report in the same format, plus one line per flaw: fixed / not
fixed, and why (F1: fixed / not fixed, ...).
```

Number the flaws F1, F2, … in the order of the ledger's **Flaws** list, worst first; the same
numbers appear on the Fix board, in R1's brief and in the report.

If the owner cannot be continued, spawn a fresh owner in the same way as the first, with its
original brief plus this message, and in its setup reset to the winner's commit instead of the
snapshot.

**Re-check brief**, for R1, a fresh verifier:

```
# You are R1. You re-check: <the thing>, after a fix
The work is at <copy path>, running at <URL>. Changes since the verdict: git -C <copy path> diff <pre-fix commit>
These flaws were reported and are said to be fixed:
F1. <flaw and its original evidence>
For each: reproduce the original evidence; report fixed / not fixed with what you ran. Then
re-score these criteria, which the fix touched, against their anchors: <criteria, anchors>.
Check, don't fix. Never push, deploy, publish, send messages or emails, spend money, change
settings or accounts, or spawn agents.
End with exactly this, nothing after it:
| Flaw | What you ran | Result |
|---|---|---|
| F1 | <steps> | fixed / not fixed |
| Criterion | Evidence | Score |
|---|---|---|
| <criterion> | <one line> | <1 to 5> |
New problems: <each with proof>, or "none".
```

**Tie-break brief (T1)**, only when your own re-run cannot settle a split: the verifier brief, with
only the disputed criterion and the candidates in dispute (fresh letters), and both verifiers'
evidence attached without saying which verifier wrote it. Its score stands.

## 6. Fact-check and disprove

The verifier brief, with these methods and reports:

- **Fact-check (Research):** the claims the conclusion rests on, numbered, each with its source
  and without its author. Open every source. Per claim: held / wrong (what the source says) /
  can't verify, with the quote found.
- **Disprove (Review):** the high and medium findings, numbered, without who found them. Try to
  prove each wrong: run the repro, trace the path, look for an upstream guard. Per finding:
  survives (with your proof) / disproved (how) / can't tell.

## 7. The brief check

Before launch, read every brief once against this list. Fix any miss; it is cheaper than a re-run.

| Check | Passes when |
|---|---|
| Stands alone | A stranger with only this text, CLAUDE.md and the repo could do the work: every fact, number and decision is pasted |
| Done means | Word for word from `plan.md`, full anchors, in every owner and verifier brief |
| One owner per thing | No file or sub-question is in two owners' **Your part** |
| Different approaches | A verifier could tell the approaches apart from the outputs alone (§3) |
| Literal | No `$VARS`, no `$(...)`; paths, SHAs, ports and run id written out |
| Setup | The pwd guard, the reset to the right commit (snapshot, contract or winner), the branch rename, its own port |
| Limits | The limits line, verbatim |
| Blind | Verifier briefs name no owner, approach or owner ID; candidates are letters in that verifier's own order |
| Report | Ends with the exact report block for its role |
| Saved | Written to `briefs/<ID>.md` |

## 8. The Agent call

All independent agents in one message:

```
Agent(
  description: "O2: calculator first",        # ID, then 2 to 4 words; a verifier's never names an approach ("V1: blind check")
  name: "o2",                                 # for SendMessage in the fix round
  subagent_type: "general-purpose",           # or a project agent in .claude/agents/ that fits exactly
  prompt: <the full brief>,
  isolation: "worktree",                      # every agent that edits code; omit for verifiers and non-code owners
  run_in_background: true
)
```

If your Agent tool does not offer `name` or `run_in_background`, leave them out and launch all owners in one
message (if launches block, post the event lines when they return together); you address an agent by the id its launch returns. Keep a table of
roster ID to agent id in the ledger. No `model`: every agent inherits yours. Verifiers are `v1`, `v2`
(re-check `r1`, tie-break `t1`); they run in your working directory, read only, and reach the
copies by absolute path. If your Agent tool runs every agent in the background by itself, you are
notified as each one finishes: post its event line then.
