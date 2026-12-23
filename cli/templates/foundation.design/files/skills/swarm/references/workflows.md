<!-- construct-placeholder: temporary content, replace before release -->

# Workflows

How to choose the workflow that produces the best result for a goal, how to size and price it,
its phases and flow line (for the rail and the card), and what "explain" shows.

## Contents

1. Choosing: when a swarm helps and when it does not
2. The workflows
3. Sizing
4. Cost, stated honestly
5. The explain rows
6. Saved teams

## 1. Choosing: when a swarm helps and when it does not

A swarm adds quality in exactly two ways: **parallel coverage** (several approaches, parts or
questions explored at once) and **fresh-eyes verification** (a checker not swayed by the
reasoning that produced the work). Handing the same task to another agent adds nothing. Work
where every step depends on the last gets worse when split, because the coordination costs more
than the work.

Go down this list; the first yes wins:

1. **Small, one right answer, or each step depends on the last?** Solo. If a mistake would be
   costly or subtle (a migration, auth, money, a tricky algorithm), Solo, checked.
2. **Finding what is wrong with something that exists?** Review.
3. **Knowing something, with parts that don't overlap?** Research.
4. **Ideas, not an artifact?** Sprint.
5. **Big, in parts that meet at stable seams** (an API and its UI, separate modules, a page and
   its emails)? Slices. If one part is itself an open design choice, run that part as Explorers
   inside the Slices. Never chain more than two workflows; past that, run two swarms.
6. **A choice you judge best when you see it** (UI, copy, an approach, an architecture)?
   Explorers.

Recommend for the best result, not the smallest team: when the space of good answers is wide and
the user will live with the result, three real versions beat one careful guess. But do not
recommend a swarm the evidence says will not help: say Solo plainly when it is the right answer.

Split by **context boundary**, never by role. Each owner takes a whole piece end to end: it
builds and tests its part, or researches and sources its question. Planner, coder and tester
chains spend more on handoffs than on work. The one role split worth making is the verifier.

## 2. The workflows

### Do it now (no card)

- **When:** trivial: a typo, a rename, one obvious edit. Do it, then one line (SKILL.md, What the user sees).

### Solo

- **When:** small, sequential, or one obvious answer.
- **Team:** none. You do it yourself, with the same done means.
- **Phases:** none (the Solo card has no rail). No record folder; the report is the chat.
- **Cost:** about 1x.

### Solo, checked

- **When:** sequential work where a subtle mistake is expensive.
- **Team:** you build, in the user's tree as you normally would; V1 checks the result against
  done means by running it; you fix the proven flaws and re-run must pass. One fix round.
- **Phases:** Plan · Build · Check · Fix · Deliver. Record folder: yes (a lighter one: ledger, V1's brief and verdict, checks).
- **Flow line:** I build it → your checks → V1 tries to break it → I fix what it proves → your checks again
- **Cost:** about 1.5 to 2x.

### Explorers: several full versions, keep the best

- **When:** the best answer is a choice you recognise when you see it.
- **Team:** 3 owners (2 when the space is narrow, 4 when it is wide and the stakes high), each
  building the whole thing end to end from a different approach, each in its own private copy
  (`isolation: "worktree"`). 2 verifiers with different methods.
- **Flow:** owners in parallel → you run must pass on each → verifiers score blind → fix round
  on the winner, with up to two borrowed parts → you merge it back and re-check.
- **Phases:** Plan · Build · Verify · Fix · Deliver
- **Flow line:** 3 owners in parallel → your checks on each → 2 blind verifiers → the winner fixes what they prove → merge → your checks again
- **Cost:** owners + 2 verifiers at half each + fix round and re-check at about 1 together +
  your own work at about 1. Three owners: about 5 to 7x; two: about 4 to 6x.

### Slices: owners of separate parts, with a contract

- **When:** big work with clear seams, where the parts can be built at the same time.
- **Before briefing, you write the contract** the parts meet at: the interfaces and data shapes,
  the names, a file ownership map (every file that will change has exactly one owner), and the
  shared files you write yourself first (types, route index, config). You commit the contract
  on top of the snapshot so every owner starts from it ([worktrees.md](worktrees.md) §6). Parallel
  owners without a contract build parts that don't fit.
- **Team:** 2 to 5 owners, one per part, each building and testing its part in its own private
  copy. 1 verifier for the integrated whole (2 when there are 4 or more parts).
- **Flow:** owners in parallel → you integrate the parts into one copy and run must pass → the
  verifier checks the whole end to end → each proven flaw goes to the owner of the file it is in
  → you merge back and re-check.
- **Phases:** Plan · Contract · Build · Verify · Fix · Deliver (joining the parts opens Verify)
- **Flow line:** I write the contract → <n> owners build their parts in parallel → I join them and run your checks → V1 checks the whole → each flaw goes to its file's owner → merge → your checks again
- **Cost:** owners + verifiers at half each + about 1 for fixes + your own work at about 1:
  about n + 2.5 to n + 3x.

### Sprint: many ideas, a few survivors

- **When:** the goal is ideas: what to build next, campaign angles, names, ways to cut a cost.
- **Team:** 3 to 4 owners, each generating 6 to 8 ideas from a different starting point
  ([briefs.md](briefs.md) §3). 2 verifiers.
- **Flow:** owners in parallel → you pool the ideas, merge near-duplicates, strip their origin →
  each verifier scores every idea alone, in its own shuffled order → you sharpen the top 3 (the
  cheapest test, the first customer, the strongest objection answered).
- **Phases:** Plan · Ideate · Score · Sharpen
- **Flow line:** <n> owners, 6 to 8 ideas each, from different starting points → pooled, origin stripped → 2 blind verifiers score every idea → I sharpen the top 3
- **Cost:** owners + 2 verifiers at half each + your own work at about 1: about 5 to 6x.

### Research: split the question, check the sources

- **When:** the goal is to know something, and the question has parts that don't overlap.
- **Team:** 2 to 4 owners, one per sub-question, each told what the other sub-questions are so it
  stays out of them. Every claim cites a source (a URL or `file:line`) with a short quote. 1
  verifier fact-checks.
- **Flow:** owners in parallel → you mark the claims the conclusion rests on → the verifier
  opens every one of those sources and marks each claim held, wrong or unverifiable → wrong
  claims go back to their owner once, or are cut → you write the answer, conclusion first.
- **Phases:** Plan · Research · Fact-check · Write
- **Flow line:** <n> owners, one sub-question each, every claim sourced → V1 opens every source the answer rests on → wrong claims re-sourced or cut → I write the answer
- **Cost:** owners + the verifier at half + your own work at about 1, plus up to half for
  re-sourcing: about n + 1.5 to n + 2x.

### Review: one owner per way it can fail

- **When:** finding what is wrong with something that exists: a pull request, a page, a plan, a
  launch, a contract.
- **Team:** 3 to 5 owners, each owning one failure mode that applies (correctness, security,
  data loss, performance, concurrency, the API contract, accessibility, clarity for the user,
  claims that could be false). 1 verifier.
- **Flow:** owners in parallel, each reporting only findings that affect correctness or the
  goal, each with proof (a failing input, a command, a trace) → you pool and deduplicate, strip
  who found what → the verifier tries to disprove every high and medium finding → only the
  survivors are reported, worst first. No code changes; fixes are a new plan if the user wants
  them.
- **Phases:** Plan · Hunt · Disprove · Report
- **Flow line:** <n> owners, one failure mode each, every finding with proof → pooled, finder stripped → V1 tries to disprove each → only survivors reported
- **Cost:** owners + the verifier at half + your own work at about 1: about n + 1.5x.

## 3. Sizing

- Use the team sizes above. Go up a step only when the goal is wide and the user will live with
  the result for a long time; go down a step when the goal is narrow.
- More than 4 competing candidates rarely helps: the verifiers can no longer separate them
  reliably, and the extra versions repeat the first four.
- At most 8 owners and 12 agent runs in one swarm. Bigger goals become two swarms, planned one
  after the other.
- Every owner and verifier inherits your model; never pass a smaller one to save cost. Saving on
  candidates or judges costs more quality than it saves.

## 4. Cost, stated honestly

- Each **owner** costs about one solo run of the task; each **verifier** about half of one;
  the **fix round and its re-check** about one together; your own work about one more.
- Add these and show "about X to Yx doing it alone" (plus or minus 20 percent, whole numbers).
- **Agent runs** is the plain count of Agent calls: owners, verifiers, the re-check, plus "(N+1
  if the verifiers split)" for the possible tie-break, so the card covers it.
- Time is the sum of the phases, shown split on the card's cost line: Build is the slowest owner
  (a component or a sub-question: 10 to 20 min; a full page or feature: 20 to 40); Verify about
  half of Build; Fix and re-check about a third of Build; Deliver a few minutes. Give the total
  as a range of plus or minus about 20 percent.
- The report sets planned against actual (agent runs, minutes). Plan honestly, so the two match.
- At 5x or more add: "On a usage-capped plan, this is a large share of one 5-hour window."
- Never round down to make the plan look cheaper.

The two alternatives on the card: the next leaner option that still verifies, and one genuinely
different option. Cost each the same way.

## 5. The explain rows

Pick the recommendation and the two alternatives from the card, and rewrite every cell for this
goal ([output.md](output.md) §4).

| | What you'd get | Where it's weak | Cost |
|---|---|---|---|
| Solo | one result, fastest | one guess at the approach; no fresh eyes | 1x |
| Solo, checked | one result, checked by fresh eyes, flaws fixed | the approach itself is never compared | about 2x |
| Explorers | several finished versions; the best verified, fixed and merged | most usage; versions converge if approaches aren't truly different | about 5 to 7x (2 owners: 4 to 6x) |
| Slices | a big thing built in parallel parts that fit | lives or dies by the contract at the seams | about n + 3x |
| Sprint | the top 3 of about 20 ideas, each with a cheap test | ideas are cheap; the value is all in the scoring | about 5 to 6x |
| Research | a sourced answer, key claims fact-checked | thin sources; the checker can only verify what it can open | about n + 2x |
| Review | only findings that survived a disprove pass, worst first | misses failure modes nobody owned | about n + 1.5x |

## 6. Saved teams

On "save this team", write `.claude/swarms/<kind-of-goal>.md` (for example
`.claude/swarms/landing-page.md`):

```
# <Team name>: for <kind of goal>

Workflow: <Explorers / Slices / ...>    Owners: <n>    Verifiers: <n>

## Owners
- O1: owns <part>; approach: <approach>
- O2: ...

## Verifier methods
- <method>
- <method>

## Done means
<the criteria with weights and anchors, as used>

## Must pass
<the commands>

## Notes from the last run
<what won and why; what to change next time>
Run record: .swarm/<RUN>/REPORT.md (local to this machine)
```

When a saved team fits a new goal, start step 2 from it, adapt it to the new goal, and say on the
plan card that it came from the saved team.
