<!-- construct-placeholder: temporary content, replace before release -->

# Agent Swarms That Pay Off

When a team of Claude Code agents beats one agent (most of the time it just costs 6x more), how to set one up, and how to judge the results blind.

You need: Claude Code and a claude.ai plan, a project in git, one check that can fail (tests, a build), and a goal where one try is a guess.

You end with one goal run as a team, a result you can trust, and a rule for when not to bother.

## 01 When a swarm pays

A swarm is one lead, a few agents working at the same time, and someone who didn't write the work checking it. It buys you exactly two things. Nothing else.

- Coverage: three directions, three suspected causes, three parts, tried at once. Instead of one careful guess, you get to pick.
- Fresh eyes: a checker who didn't write it, and can't tell whose it is. The agent that built it is the worst judge of it.

The trap: three agents, same task, no real difference between them. You get three versions of the same answer and three times the bill. Agents given the same job converge. The difference has to be designed in (section 03).

| Swarm it | Just ask one agent |
| --- | --- |
| A page or flow you'll judge by looking at it | A typo, a rename, a one-file fix |
| A bug whose cause you can't see after a first look | A question with one right answer |
| Ideas: names, angles, what to build next | A migration or refactor where each step needs the last |
| "Should I even build this?" | Anything you'd explain faster than you'd brief |
| A change you're about to ship | |

The test: before you split anything, could you tell the three results apart by looking? If not, it's one agent's job. The docs say it plainly: every subagent sends its own requests, and they count against the same usage as your chat.

Subagent facts (from "Create custom subagents", code.claude.com/docs/en/sub-agents):

| Fact | Value |
| --- | --- |
| Subagents running at once, by default | 20 (changes with `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS`) |
| Where they run | In the background, with a note when each finishes |
| Where their permission prompts show up | Your chat |
| How deep subagents can start subagents | 3 levels |

Agent teams (experimental, teammates that message each other) are a different thing: the costs page puts them at about 7x the tokens of a normal session.

## 02 The five shapes

Every swarm is one of these. The shape decides the team, so pick it first. "x" is times one agent doing the same job alone, and is an estimate. Count it before you start.

| Shape | The job | The team | How it wins | About |
| --- | --- | --- | --- | --- |
| Prototype | A page, a flow, copy, an architecture | 3 owners build the whole thing, each a different way. 2 checkers. | You pick from three real versions, not one guess | 5–7x |
| Brainstorm | Names, angles, what to build next | 3–4 owners, 6–8 ideas each, from different starting points. 2 checkers. | The top 3 of ~20, each with a cheap test | ~5x |
| Patch | A bug with no obvious cause | A failing test first. 2–3 owners, one suspected cause each. 1 checker tries to break the fixes. | The smallest fix that holds, at the cause | 3–4x |
| Validate an idea | "Should I build this?" | Owners take demand, competitors and price, cost to build. 1 checker opens every source. | Go / reshape / don't, sourced, and the first test | 3–5x |
| Validate a fix | A change before it ships | 3–5 owners, each tries to break it one way: security, data, edge cases. 1 checker disproves. | Only problems that survived a disprove pass | 4–6x |

### Pick the shape in five questions

1. Would one try be a guess? No: one agent, done. Yes: keep going.
2. A bug with no obvious cause? Yes: patch.
3. A change about to ship? Yes: validate a fix.
4. "Should I build this?" Yes: validate an idea.
5. Ideas, not a thing? Yes: brainstorm.
6. Otherwise, you'll judge it by seeing it: prototype.

Big work in clean parts (an API and its screens)? Build in parts, against a contract you write first.

Split by what, never by who. The first instinct is a planner, a coder and a tester. It's the worst split: they spend more on handoffs than on work, and nobody owns the result. Each agent owns a whole piece, end to end. The one role worth splitting off is the checker.

## 03 The brief that stands alone

An agent sees its brief, your `CLAUDE.md`, and a git status. Not your chat. Not the files you just read. So everything it needs goes in the brief. Paste, don't point.

One owner's brief. Every owner gets the same shape; only the approach changes:

```text
You own: one complete version of [ledgerly]'s pricing page. You build it end to end. Others are building other versions. You won't see them.

What I want to achieve: a freelancer lands, knows in seconds which plan fits, trusts it, and signs up.

Your approach: calculator first. The first thing they meet is one question, "how many invoices a month?", answered with the plan, its price and why. Commit to it fully. Drifting to the middle defeats the point.

What you know: next.js, tailwind, components in components/ui. Prices only from lib/plans.ts: [$9 / $29 / $79, 20% off yearly]. Buttons go to /signup?plan=<id>.

What I don't want: no new dependencies, no payment code, nothing invented: no feature, number or quote that isn't above. Never push, deploy, or start other agents.

The goal: done when pnpm build and pnpm test pass, and a checker can say which plan fits in 10 seconds at 375px and 1280px.

Review: open it at both widths before you stop. Then report: what you made, the last lines of each check, your 3 big decisions, your weakest part.
```

### Make the approaches actually different

Vary one axis per owner:

| Axis | What it changes | Examples |
| --- | --- | --- |
| Strategy | How it solves it | A table, a calculator, one recommended plan |
| Assumption | What it bets is true | They know us / they've never heard of us |
| Starting point | What it leads with | The proof, the product, the price |
| Constraint | What it refuses | No JavaScript, one file, no new tables |

Never personas: "you are a visionary designer" changes nothing. The test: could a checker tell the approaches apart from the results alone?

The mistake the lead made: in one test run, the lead gave an owner a feature the product doesn't have ("shows who added each item") as an example. That version lost on honesty, and it was the lead's fault, not the owner's. Now every owner gets the same list of true facts, and an approach never adds to it.

## 04 Private copies

Three agents editing one folder overwrite each other. So each one gets a git worktree: same repo, its own folder, its own branch. One line does it: `isolation: worktree` in the agent's frontmatter, or on the call.

| Property | What it means |
| --- | --- |
| Not HEAD | The copy starts from the remote's default branch, unless `worktree.baseRef` is `"head"`. |
| Clean | A fresh checkout of tracked files. What you haven't committed isn't there. |
| Locked | While the agent runs, so nothing removes it. |
| Removed | Afterwards, only if the agent changed nothing. |

Gitignored files like `.env` come along only if listed in `.worktreeinclude`. (Sources: "Create custom subagents" and "Worktrees", code.claude.com/docs/en/sub-agents, /worktrees.)

That second fact bites. You're mid-edit, and the agents build on yesterday's code. So snapshot first:

1. Snapshot your tree: a commit of everything you have, made through a temporary index. Your branch and staging stay untouched.
2. Reset each copy: the first thing in every brief is `git reset --hard <snapshot>`, then rename its branch to `swarm/<run>/<n>` (for example `swarm/<run>/2` for owner 2).
3. Collect by branch: find each copy by its branch, and run your checks there yourself. Never trust "tests pass".
4. Merge back, uncommitted: apply the winner as changes you review. Keep the before and after, so undo is one command.

The snapshot:

```sh
cp "$(git rev-parse --git-path index)" /tmp/snap.index
GIT_INDEX_FILE=/tmp/snap.index git add -A -- . ':(exclude).claude/worktrees'
TREE=$(GIT_INDEX_FILE=/tmp/snap.index git write-tree)
SNAP=$(git commit-tree "$TREE" -p HEAD -m "snapshot")
git branch swarm/<run>/snapshot "$SNAP"
# your status: exactly as before. nothing you see changes
```

The bug in the collect step: if an agent forgot to rename its branch, the collect step looked for its copy, found nothing, and ran `git -C "" add -A && git commit`. Git reads `-C ""` as "right here". So it committed all the uncommitted work onto the user's own branch. Now it stops when the copy is missing, and a test on real repos proves it.

Keep your hands off `.git`: Claude Code asks before any write inside `.git` or `.claude`, even with edits auto-accepted. So scratch files live in a temp folder, and only git commands touch `.git`. No prompts mid-run.

## 05 Judging blind

The part everyone skips. It's the part that makes the swarm worth paying for. Write what "done" means before anyone starts, and never change it mid-run.

| Done means | Weight | 1 | 3 | 5 |
| --- | --- | --- | --- | --- |
| Must pass | — | `pnpm build`, `pnpm test`, `curl` the page. You run these yourself. Fail = out, before any checker sees it. | | |
| Picks a plan fast | x3 | Has to read everything | Clear, but needs the full table to choose | Which plan and why, in 10 seconds, at 375px and 1280px |
| Trust when paying | x2 | Cost doubts unanswered | Answered, but far from the button | Yearly, cancelling, limits answered where the doubt comes up |
| Fits the codebase | x1 | New styles, broken at 375px | Mostly existing parts | Only existing components, no console errors |

Use anchors two strangers would agree on. "Looks professional" isn't one. "Says what it does in five seconds" is.

1. Letters, shuffled. Checker 1 sees owner 2 as A. Checker 2 sees owner 3 as A. Position bias cancels out.
2. Scrub the names. No approach in commit messages, file names or comments. `calculator-first.tsx` gives it away.
3. One at a time. Each version is scored alone against the anchors. Side by side, judges flip with the order.
4. Two methods. One checker uses it like a customer. One tries to break it. A split of 2+ points: you check it yourself.

The checkers never saw the pages: on a first run, the checkers ran in the background, and opening a browser there needs your approval. So they judged the design from the CSS, and said so. Now the lead takes every screenshot before the checkers start and hands each one its own copies, named by letter.

### How the winner is picked

- Score × weight, per checker, then averaged. Example: 4·3 + 3.5·2 + 5 = 24 of 30.
- Within 10% is a near tie: the higher score on the heaviest criterion wins.
- An unproven "can't check it" scores 1. No evidence, no points.
- The winner may borrow up to 2 parts from the others. Never a blend nobody built.

One fix round, then stop. The winner fixes only what the checkers proved, and a fresh checker re-checks. In one run the fix made the page scroll sideways at 200% text zoom. The re-check caught it, so the version from before the fix shipped. A fix that makes anything worse doesn't ship.

## 06 What it costs

Measured on a small test site (two runs on a 1-page test site and one on a 3-file test shop, measured with `claude -p --output-format json`, field `total_cost_usd`). Your project will differ.

| Number | What it was |
| --- | --- |
| 6 | Agent runs for three versions of a hero: 3 owners, 2 checkers, 1 re-check |
| ~25 min | For the whole run, by its own count. Owners work at the same time. |
| $6.78–$7.55 | Per run at API prices, as Claude Code estimated it. On a plan it's usage, not dollars. |
| $0.49 | For a bug it didn't swarm: it saw the cause and just fixed it |

Quality first. The default is always the best result, not the smallest bill. These levers are only for when you ask to spend less, and nothing ever runs below Sonnet 5.5 at high effort.

| Spend less | Saves | Gives up |
| --- | --- | --- |
| Drop versions that fail the checks before judging | A checker | Nothing |
| Skip the fix round when nothing was proven wrong | ~1x | Nothing |
| One checker instead of two | ~0.5x | Bias no longer cancels out |
| Two versions instead of three | ~1.5x | The third might have won |
| Checkers on Sonnet 5.5, high effort. Never lower, never Haiku | Some | A little judgment on close calls. Owners keep the strong model. |

One tiny experiment: pick one thing you'd normally build once and settle for. Run it as two versions with different approaches, then have a fresh agent score both without knowing which is which. See if the one you'd have built won.

Split by what, not who. Judge it blind. Pay for coverage, not copies.

Sources (code.claude.com/docs/en/): sub-agents, worktrees, permissions, permission-modes, costs.
