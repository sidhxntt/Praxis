<!-- construct-placeholder: temporary content, replace before release -->

# Worked example: one complete run

One Explorers run on a code goal: the quality bar to match, not a script. **Why** marks the calls.

Contents: 1. The goal · 2. The card and explain · 3. One owner brief · 4. Build · 5. Verify · 6. Decision and fix round · 7. The report · 8. The record

## 1. The goal and what the lead found

> /swarm build our pricing page. try a few directions and give me the best one

After the acknowledgement, the lead read the repo. **Ledgerly**, invoicing for freelancers:
Next.js, Tailwind, pnpm, Vitest. Plans in `lib/plans.ts` ($9 / $29 / $79, 20% off yearly); no
pricing page yet. Preflight: on `feat/billing`, `lib/plans.ts` modified and
`components/ui/Toggle.tsx` untracked (the new prices exist only there); `.env.local` ignored.

**Why Explorers:** you recognise the right pricing page by seeing it. **Why the snapshot:** a copy from `main` would lack the new prices and the Toggle.

## 2. The card and explain

> **/swarm** · Ledgerly's pricing page · Plan
>
> Plan ● · Build ○ · Verify ○ · Fix ○ · Deliver ○
>
> **Outcome:** one finished, tested pricing page on `feat/billing`, chosen from three real directions.
>
> **Recommended: Explorers.** Which direction converts is the expensive unknown, so three real pages beat one careful guess.
>
> **Flow:** 3 owners in parallel → your checks on each → 2 blind verifiers → the winner fixes what they prove → merge → your checks again
>
> **Team**
>
> | | Owns | Approach |
> |---|---|---|
> | O1 | a full page | comparison first: three plans side by side, Studio anchored |
> | O2 | a full page | calculator first: "how many invoices a month?" picks the plan |
> | O3 | a full page | outcome first: what late invoices cost, price as a fraction of it |
> | V1 · V2 | blind scoring | V1 uses it as a freelancer would · V2 tries to break it |
>
> **Done means** · the full 1, 3 and 5 anchors go into every brief
>
> | | Weight | Scores 5 when |
> |---|---|---|
> | Your checks: `pnpm build` · `pnpm test` · `/pricing` responds | must pass | every one exits cleanly, run by me on every version |
> | Picks the right plan fast | x3 | within 10 seconds they can say which plan and why |
> | Trust when paying | x2 | yearly, cancelling and limits answered where the doubt arises |
> | Fits the look, clean at 375px | x1 | indistinguishable from the app, no console errors at either width |
>
> **Cost:** 6 agent runs (7 if the verifiers split; a failed agent is re-run once, and counted) · about 5 to 7x doing it alone · roughly 30 to 45 min (Build ~20 · Verify ~10 · Fix ~8 · Deliver ~3). On a usage-capped plan, this is a large share of one 5-hour window.
>
> **Assuming:** your uncommitted `plans.ts` and `Toggle` are included · prices only from `lib/plans.ts` · no new dependencies
>
> **Questions:** 1. Plan buttons go to `/signup?plan=…` or to Stripe checkout? Default: `/signup`, no payment code touched.
>
> **Other ways:** Explorers with 2 owners (about 4 to 6x): one fewer direction · Sprint (about 5 to 6x): about 20 pricing angles scored blind, the top 3 sharpened; ideas, no page built. Say **explain** for the trade-offs.
>
> **Run it?** yes takes the defaults · or answer, "go leaner", "explain", or change anything

**Why one question:** the checkout target changes what every owner touches. **Why the anchors
on the card:** the user sees exactly what "best" will mean before anything is spent. The user
said "explain":

> **/swarm** · Ledgerly's pricing page · Plan
>
> | | What you'd get | Where it's weak | Cost |
> |---|---|---|---|
> | **Explorers** (recommended) | 3 distinct pages; the best one, fixed after a blind check | most usage | about 5 to 7x |
> | Explorers, 2 owners | 2 pages, the better one fixed | the third direction might have won | about 4 to 6x |
> | Sprint | the 3 strongest of about 20 pricing angles, each with a cheap test | no page: you still have to build the winner | about 5 to 6x |
>
> I'd still pick Explorers because on a page whose only job is converting, which direction wins is the unknown, and three directions is how you find it. Run it?

The user: "yes". G1 passes; the `/signup` default stands. The lead wrote the excludes, the record
folder, `ledger.md` and `plan.md`, took the snapshot, then wrote the six-run roster into the ledger.

## 3. One owner brief

O2's brief, as saved to `briefs/O2.md` and sent; O1 and O3 differ only in ID, approach, port and
branch number.

```
# You are O2. You own: one complete version of Ledgerly's pricing page

## The goal, and why it matters
Ledgerly is invoicing for freelancers, with no pricing page. The page's job: a freelancer lands,
knows within seconds which plan fits, trusts it, and clicks through to sign up.

## Your part
The page at app/pricing/page.tsx and any components under components/pricing/.
Not yours: lib/plans.ts (read, never edit), components/ui/ (use, don't change), everything else.

## Your approach
Calculator first. The first thing a visitor meets is one question (how many invoices do you send
a month?), answered with the plan that fits, its price and why. The full comparison comes after.
Others take different approaches; you won't see their work. Commit fully; drifting to the middle defeats the point.

## What you know
- Next.js app router, TypeScript, Tailwind; use components/ui/{Button,Card,Badge,Toggle}.
- Prices only from lib/plans.ts (PLANS, YEARLY_DISCOUNT; tests/plans.test.ts checks it). Limits:
  Solo 5 invoices a month, Studio 50, Agency unlimited. Yearly = monthly x 12 x (1 - YEARLY_DISCOUNT).
- Buttons link to /signup?plan=<id>. No payment code, no new dependencies. Check 375px and 1280px.

## Done means
Must pass: pnpm build · pnpm test · curl -fsS localhost:4102/pricing
| Criterion | Weight | 1 | 3 | 5 |
|---|---|---|---|---|
| Picks the right plan fast | x3 | must read everything to choose | clear, but needs the full comparison | within 10 seconds they can say which plan and why |
| Trust when paying | x2 | cost doubts unanswered | answered, away from where they arise | yearly, cancelling and limits answered where the doubt arises |
| Fits the look, clean at 375px | x1 | foreign styles, or broken at 375px | mostly existing components | indistinguishable from the app, no console errors at either width |
Verifiers will check this blind, by running it. Length and polish are not quality.

## Setup: do this first, exactly
Your working directory should be your own private copy of the repo (a git worktree), on the wrong commit. Sync it:
0. pwd                                 (if it prints /Users/dev/ledgerly, you are in the user's own copy:
                                        run nothing else, change nothing, and report "not isolated")
1. git reset --hard 9f3c2e1a7b4d8e06c5a1f2b39d7e4c6a8b0f1e23
2. git rev-parse HEAD                  (must print 9f3c2e1a7b4d8e06c5a1f2b39d7e4c6a8b0f1e23; if not, stop and report)
3. git branch -m swarm/1116-1012/2
4. cp -p "/Users/dev/ledgerly/.env.local" ".env.local"     (never print it)
5. pnpm install --frozen-lockfile
6. Put the output of `pwd` and `git branch --show-current` in your report.
Work only here. /Users/dev/ledgerly is the user's live copy: never touch it beyond the cp line.
Servers: port 4102 only (PORT=4102 pnpm dev); stop what you start before you report. No database.
Commit as you go: git add -A && git commit -m "swarm: candidate" (exactly that message; never name
your approach in commits, file names or comments). No git identity: git -c user.name=swarm -c
user.email=swarm@localhost commit -m "swarm: candidate". Never change git config, switch branches, rebase, merge or push.

## Authority and limits
You own this part: decide inside it; don't ask or offer options. Work around outside blockers and say so.
Never push, deploy, publish, send messages or emails, spend money, change settings or accounts,
or spawn agents.

## When to stop
Stop when every must-pass command passes and you have checked each scored criterion once by
opening the page at both widths, or when the same blocker has beaten you twice. Then report.

## Report back
End with exactly this, nothing after it:
- **Delivered:** what you made; pwd, branch and last commit.
- **Files:** every file you created or changed, one line each: path · new or edited · what it does now.
- **Checked:** each must-pass command and the last lines of its output, quoted. Paste failures.
- **Decisions:** the 3 calls that shaped your work, and why.
- **Weakest part:** what you would fix with more time, and anything not done.
- **Confidence:** low / medium / high.
```

**Why the brief check caught something:** the first draft of O3's brief said "see plans.ts for
the limits"; the "stands alone" row failed, and the limits were pasted in.

## 4. Build

> **/swarm** · Ledgerly's pricing page · Build
>
> Plan ✓ · Build ● · Verify ○ · Fix ○ · Deliver ○
>
> | | Owns | Status | Your checks |
> |---|---|---|---|
> | O1 · comparison first | full page | working | – |
> | O2 · calculator first | full page | working | – |
> | O3 · outcome first | full page | working | – |
>
> 3 owners running in parallel, each in a private copy of your repo. One line from me as each finishes.

> **O2** back (11 min): your checks pass on its copy, 3 of 3. 1 of 3 in.
>
> **O1** back (14 min): your checks pass on its copy, 3 of 3. 2 of 3 in.
>
> **O3** back (16 min): `pnpm test` fails on its copy, 47 of 48: out. 3 of 3 in.
>
> **O3** reported its tests passing; on its copy 1 of 48 fails (a hardcoded yearly price). Noted in the record.

**Why the lead runs must pass itself:** O3's claim was wrong, and `checks/O3-test.txt` proves it.

## 5. Verify

> **/swarm** · Ledgerly's pricing page · Verify
>
> Plan ✓ · Build ✓ · Verify ● · Fix ○ · Deliver ○
>
> | | Status | Your checks | Time |
> |---|---|---|---|
> | O1 · comparison first | in the running | 3 of 3 | 14 min |
> | O2 · calculator first | in the running | 3 of 3 | 11 min |
> | O3 · outcome first | out | `pnpm test` 47 of 48 | 16 min |
>
> Verifying blind: V1 uses each version as a freelancer would, V2 tries to break it; each sees them as letters in its own order.

V1 saw O2 as A and O1 as B. Its report, saved to `verdicts/V1.md`:

> **A**
>
> | Criterion | Evidence (what you ran or opened, what you saw) | Score |
> |---|---|---|
> | Picks the right plan fast | 1280px: typed 12, Studio recommended with price and reason in about 4s; 375px: the same after scrolling past the hero | 5 |
> | Trust when paying | cancelling and limits answered under the recommendation; on yearly, the card still shows $29/mo | 4 |
> | Fits the look, clean at 375px | only components/ui; no console errors at either width | 5 |
>
> Flaws that matter:
>
> 1. the yearly toggle doesn't update the recommendation card · proof: entered 12, switched to yearly; table $23.20/mo, card $29/mo · breaks: Trust when paying
>
> Worth keeping: the one-line reason under the recommendation (components/pricing/Recommendation.tsx:18-24)
>
> **B**
>
> | Criterion | Evidence | Score |
> |---|---|---|
> | Picks the right plan fast | three columns, limits on row 2; choosing still means reading all three | 3 |
> | Trust when paying | an FAQ under the table answers switching, overages and cancelling | 5 |
> | Fits the look, clean at 375px | existing components; the anchored-plan border is a new style | 4 |
>
> Flaws that matter: none found after both widths, the toggle and long plan names
>
> Worth keeping: the FAQ block (components/pricing/Faq.tsx)

> **V1** back: scored 2 versions on 3 criteria, every score with evidence. 1 of 2 in.
>
> **V2** back: scored 2 versions on 3 criteria, every score with evidence. 2 of 2 in.
>
> V1 and V2 split on "picks the right plan fast" for O2 (5 vs 3). Checking it myself.
>
> Checked "picks the right plan fast" on O2 myself: at 375px the first screen is an empty calculator, no plan or price. Scored 4.

V2 (tries to break it), in its own order: O2 at 3 / 3 / 5, O1 at 3 / 4 / 4.

## 6. Decision and fix round

The ledger's **Scores**: O2 = 4 x3 + 3.5 x2 + 5 x1 = **24.0**; O1 = 3 x3 + 4.5 x2 + 4 x1 = **22.0**.
24.0 vs 22.0 is within 10 percent, a near tie, so the top-weighted criterion decides: O2 4.0
against O1 3.0. G3 passes (O2 scores 4 on the top-weighted criterion).

**Why not blend:** half calculator, half table is a page nobody built or checked; the FAQ is
self-contained, so it is borrowed.

> **/swarm** · Ledgerly's pricing page · Fix
>
> Plan ✓ · Build ✓ · Verify ✓ · Fix ● · Deliver ○
>
> | | Score | Proven flaws | Best part |
> |---|---|---|---|
> | **O2 · calculator first** | **24.0 / 30** | 2 | the one-line reason under the plan |
> | O1 · comparison first | 22.0 / 30 | 0 | the FAQ |
>
> O2 leads. Fixing F1 and F2 and bringing in O1's FAQ, then R1 re-checks.

The lead recorded O2's pre-fix commit and sent to `o2`:

```
Your version was chosen. Blind verification found these flaws, each proven:
F1. At 375px the page opens on an empty calculator with no plan or price on the first screen
    (opened /pricing at 375x812). Show a default recommendation (10 invoices: Studio) on load.
F2. The yearly toggle doesn't update the recommendation card: entered 12, switched to yearly;
    the table showed $23.20/mo, the card still $29/mo.
Also bring in, if it fits without a rewrite: the FAQ block under the comparison table
(git show swarm/1116-1012/1:components/pricing/Faq.tsx). If it doesn't fit, skip it and say why.
Fix only these; don't redesign or add features. Re-run the must-pass commands and commit as
before. Same limits as before. Report in the same format, plus one line per flaw: fixed / not
fixed, and why (F1: fixed / not fixed, ...).
```

> **O2** back from the fix round: F1 fixed, F2 fixed, FAQ in. Your checks pass, 3 of 3.
>
> **R1** confirms F1 and F2 fixed; nothing scores lower.
>
> Merging O2 into your working tree and re-running your checks there.

## 7. The report

> **/swarm** · Ledgerly's pricing page · Done
>
> Plan ✓ · Build ✓ · Verify ✓ · Fix ✓ · Deliver ✓
>
> **Done.** Ledgerly's pricing page, on `feat/billing` as uncommitted changes next to yours, ready for review.
>
> **Why this one:** a freelancer gets their plan, its price and the reason in one step.
>
> **Scorecard** · blind, before the fix, averaged over 2 verifiers
>
> | | Your checks | Picks fast x3 | Trust x2 | Look x1 | Score |
> |---|---|---|---|---|---|
> | **O2 · calculator first** · winner | pass | 4.0 | 3.5 | 5.0 | **24.0 / 30** |
> | O1 · comparison first | pass | 3.0 | 4.5 | 4.0 | 22.0 / 30 |
> | O3 · outcome first | fail: `pnpm test` (hardcoded yearly price) | | | | out |
>
> **What changed** · 5 files, +412 −0
>
> | File | Change |
> |---|---|
> | `app/pricing/page.tsx` | new: the page, calculator first, comparison below |
> | `components/pricing/Calculator.tsx` | new: invoices a month in, plan out; Studio by default |
> | `components/pricing/Recommendation.tsx` | new: plan, price and the one-line reason; follows the yearly toggle |
> | `components/pricing/Comparison.tsx` | new: the three plans, limits first |
> | `components/pricing/Faq.tsx` | new: switching, overages, cancelling (from O1) |
>
> **Gates:** G1 approved ✓ · G2 your checks on every version ✓ · G3 blind verdict, 2 of 2 verifiers ✓ · G4 fixes re-checked ✓ · G5 your checks in your tree ✓
>
> **Decided by:** near tie (24.0 vs 22.0, within 10 percent); O2 is higher on picks fast, 4.0 vs 3.0.
>
> **Fixed before delivery:** F1 a default recommendation and price on load at phone width · F2 the yearly toggle updates the recommendation.  **Borrowed:** the FAQ, from O1.
>
> **Worth knowing:** 1. The calculator still asks for a number before the full table; some visitors will scroll past it. 2. O3's line "Late invoices cost more than any plan" could be a headline.
>
> **Needs you:** nothing.
>
> **Undo:** `git apply -R /Users/dev/ledgerly/.git/swarm-1116-1012.patch`
>
> **Run record:** `/Users/dev/ledgerly/.swarm/1116-1012/REPORT.md` (every brief, return, check log and verdict)
>
> **Used:** 6 agent runs (planned 6) · about 6x doing it alone · 38 min (planned 30 to 45).
>
> Clean up the private copies and swarm branches? · Save this team for next time?

**Why every line can be trusted:** each one points at a file in the record: the scorecard at
`verdicts/`, the O3 line at `checks/O3-test.txt`, G5 at `checks/tree-*.txt`.

## 8. The record

`REPORT.md`, after the summary (abridged):

```
## Team
| ID | Owns | Approach | Brief | Time | Result |
|---|---|---|---|---|---|
| O1 | full page | comparison first | [briefs/O1.md](briefs/O1.md) | 14 min | in the running · 22.0 |
| O2 | full page | calculator first | [briefs/O2.md](briefs/O2.md) | 11 min | winner · 24.0 |
| O3 | full page | outcome first | [briefs/O3.md](briefs/O3.md) | 16 min | out: pnpm test |
| V1 | blind scoring | uses it as a freelancer would | [briefs/V1.md](briefs/V1.md) | 8 min | 2 versions scored |
| V2 | blind scoring | tries to break it | [briefs/V2.md](briefs/V2.md) | 9 min | 2 versions scored |
| R1 | re-check | reproduce F1, F2; re-score trust | [briefs/R1.md](briefs/R1.md) | 3 min | both fixed |

## Build: claims against checks
| | Claimed | Your checks | Log |
|---|---|---|---|
| O3 | tests pass | `pnpm test` 47 of 48: plans.test.ts "yearly price follows YEARLY_DISCOUNT" | [checks/O3-test.txt](checks/O3-test.txt) |

## Verification
Methods: V1 uses each version as a freelancer would · V2 tries to break it.
Letter key: V1 A=O2 B=O1 · V2 A=O1 B=O2.
Splits: "picks fast" on O2, V1 5 vs V2 3; the lead opened /pricing at 375x812: empty calculator
on the first screen; scored 4, replacing both.
Decision: O2 (12 + 7 + 5) = 24.0; O1 (9 + 9 + 4) = 22.0. Within 10 percent: near tie, decided
by the top-weighted criterion, picks fast, O2 4.0 vs O1 3.0.

## Incidents
14:27 O3 claimed its tests passed; they did not → out, noted.

## Timeline
14:09 approved · 14:11 launched O1 O2 O3 · 14:22 O2 back · 14:25 O1 back · 14:27 O3 back ·
14:28 V1 V2 launched · 14:36 V1 back · 14:37 V2 back · 14:38 split settled · 14:39 fix sent ·
14:43 O2 back, R1 launched · 14:46 R1 back, merged, G5 · 14:47 reported (38 min)
```
