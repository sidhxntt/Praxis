<!-- construct-placeholder: temporary content, replace before release -->

# Verification

How the best result is chosen by criteria fixed before anyone started, checked by running it,
judged blind, and fixed once before delivery.

## Contents

1. Writing done means
2. Must pass, run by you
3. The blind protocol
4. Deciding
5. The fix round
6. When every candidate fails
7. When a verifier fails

## 1. Writing done means

Done means is what the card shows and every brief repeats. It has two parts:

- **Must pass**: commands with an exit code, which you run yourself on every candidate (build,
  tests, type check, lint if the project uses it, `curl -fsS localhost:<port>/<route>`). A static
  site has no dev server: serve the copy with `python3 -m http.server <port>` (`python` on Windows) for the curl.
  Pass or fail. A candidate that fails is out.
- **Scored criteria**, 2 to 4: everything that needs eyes or judgment, checked by verifiers.
  Each has a weight (the one the user cares most about x3, the next x2, the rest x1) and anchors for
  1, 3 and 5 concrete enough that two strangers would agree. Observations that are really
  yes/no ("no console errors at 375px") are a criterion with 1 = fails, 5 = holds. Say how bad
  is bad: an error that breaks a feature is a 1; a missing favicon is a 4.

Anchor taste to something observable: "a first-time visitor can say what the product does after
five seconds on the first screen", not "looks professional".

Example, code (Explorers):

| Criterion | Weight | 1 | 3 | 5 |
|---|---|---|---|---|
| Must pass: `npm run build`, `npm test`, `curl -fsS localhost:<port>/pricing` | pass/fail | | | |
| A visitor can pick a plan | x3 | plans unclear, no button on the first screen | clear, button below the first screen | one recommended plan and its button on the first screen at 375px and 1440px |
| Fits the codebase | x2 | new patterns, duplicated components | mostly existing components | only existing components and tokens |
| Holds at the edges | x1 | toggle, long names or 375px break it | minor glitches | toggle, long names, missing prices, 375px and no console errors all hold |

Research: must pass = every claim the answer rests on has a source the fact-check could open;
criteria: decisive answer (x2) · grounded in this case · names what would change it.
Sprint: worth to whoever needs it (x2) · how soon and cheaply testable · different from what
exists · fits the user's constraints. Review: per finding: proven by a repro · real impact ·
clear, small fix.

## 2. Must pass, run by you

As each owner returns: collect it ([worktrees.md](worktrees.md) §5), then in its copy run every
must-pass command with its output redirected to `checks/<ID>-<command>.txt` (naming in
[record.md](record.md) §2)
([record.md](record.md) §2), recording pass or fail in the ledger's roster. For a `curl` check,
start the app on port 4300, check, stop it. Put each result next to the owner's claim (its
**Checked** line); a mismatch gets the "claim was wrong" event line and a row in the record's
**Build: claims against checks**. This is gate **G2**: a candidate that fails it is `out`.

Non-code: check the structure done means demands (every claim sourced, every idea complete,
every finding proven). Missing structure is junk: re-run that owner once.

## 3. The blind protocol

1. **Out first.** Candidates failing must pass are not shown to verifiers. None passes: §6.
2. **Scrub.** Search each candidate for its approach words and owner number:
   `git log --format=%B "swarm/$RUN/snapshot..swarm/$RUN/$N"` and
   `git diff "swarm/$RUN/snapshot" "swarm/$RUN/$N" | grep -inE '<approach words>|owner [0-9]|(^|[^a-z0-9])o[0-9]([^0-9]|$)'`.
   Remove only the label, with a new neutral commit in that copy. Text candidates: copy each
   into `.swarm/<RUN>/blind/verifier-<k>/<letter>.md` without heading or byline.
3. **Letters, shuffled per verifier.** V1: A = O2, B = O3, C = O1; V2: A = O3, B = O1, C = O2.
   Position bias cancels out. The key goes in the ledger's **Letter key** and nowhere a
   verifier or the user can see it.
4. **Different methods.** One verifier uses each candidate as its user would; one tries to
   break it. Non-code: one checks sources, one argues the strongest case against. Both score
   every criterion.
5. **Absolute.** Each candidate is scored alone against the anchors; only you compare.
   Pairwise judging flips with order far more often.
6. **Serve once.** For anything with a UI or API, start each candidate yourself from its copy
   path on its owner's port, in the background; give verifiers the URLs; stop the servers after.
   Two verifiers serving from one copy collide.
   **How verifiers look at a page.** Browser tools, if the session has them connected. Otherwise
   headless Chrome, which every verifier brief includes with its own profile folder and port:
   `"<chrome>" --headless=new --hide-scrollbars --window-size=1440,1100 --virtual-time-budget=4000
   --user-data-dir=<scratch>/chrome-v<k> --screenshot=<scratch>/<letter>-1440.png <url>`, then Read
   the PNG. Headless Chrome will not render narrower than about 500px, so for phone widths screenshot
   a wrapper page instead: `<iframe src="<url>" style="width:375px;height:1500px;border:0">` in a
   1000px window. (`<chrome>`: macOS `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; Windows
   `C:\Program Files\Google\Chrome\Application\chrome.exe`; Linux `google-chrome` or `chromium`.
   Find it once before briefing verifiers and paste the path, with each verifier's own profile
   folder and port, under **How to look** in its brief.)
7. Launch both verifiers in one message. Save each one's report to `verdicts/V<k>.md` as it returns.

Slices: one integrated result, so no letters; the verifier checks the whole. Sprint: verifiers
score every idea from the pooled, origin-stripped list. Review: the disprover gets findings
without who found them.

## 4. Deciding

1. Translate letters back to owner IDs with the ledger's key, and fill its **Scores** table:
   per criterion and candidate, each verifier's score and the one that stands.
2. **"Can't verify"**: check it yourself. If you can't either, it scores 1: unproven earns
   nothing.
3. **Splits** (verifiers 2 or more apart on a criterion, for a candidate that could win): read
   both pieces of evidence and re-run the check yourself; your result replaces both scores.
   If it is judgment you cannot reproduce, T1 ([briefs.md](briefs.md) §5) scores just that
   criterion; its score stands. Never a second. Each split, and how it was settled, goes in the
   record.
4. **Score**: per verifier, sum of score x weight; average the verifiers. Highest wins.
5. **Near ties** (within 10 percent): higher on the top-weighted criterion, then fewer proven
   flaws, then the smaller change. Whichever rule decided becomes the report's **Decided by**.
6. **Too weak**: a leader below 3 on the top-weighted criterion fails **G3** and is treated as §6.
7. **Borrow, don't blend.** At most two parts from other candidates, taken from the "worth
   keeping" lines: self-contained, improving a criterion where the winner is weaker, fitting
   without a rewrite. The winner's owner brings them in during the fix round, so they get
   verified. Never stitch versions into one nobody built.

## 5. The fix round

1. Record the winner's pre-fix commit in the ledger.
2. The list: every proven flaw that affects done means, worst first, numbered F1, F2, … in the
   ledger's **Flaws**, plus the borrowed parts. No proven flaws and nothing to borrow: skip the
   round, show `Fix –` on the rail and G4 as skipped.
3. Send the fix-round message ([briefs.md](briefs.md) §5); collect the result again
   ([worktrees.md](worktrees.md) §5) and re-run must pass.
4. Serve the fixed winner again from its copy on its port, then R1, a fresh verifier, re-checks the flaws and re-scores the criteria the fix touched: gate
   **G4**. The fix round reuses the winning owner, so it costs about one more run, counted on
   the card with the re-check.

Stop rules:

| After the re-check | Do |
|---|---|
| Must pass passes; flaws fixed; no re-scored criterion lower | Deliver the fixed version. |
| Must pass passes; some flaws remain | Deliver it; list them under **Worth knowing**. |
| Must pass passes; a re-scored criterion is lower | Deliver the pre-fix commit (`git -C <copy> reset --hard <pre-fix>`); say which fix made it worse. |
| Must pass passes; the fixes hold but caused a new, smaller problem (no criterion lower) | Deliver the fixed version; put the new problem first under **Worth knowing**. |
| Must pass fails | One second round for that failure only. Still failing: deliver the pre-fix commit. Never a third round. |

Slices: each flaw goes to the owner of its file, who fixes in its own copy; you merge its branch
into `whole` again. Research: wrong claims go back to their owner once; anything still
unsupported is cut. Sprint and Review: no agent round; you sharpen the top three, or write the
fixes, yourself.

## 6. When every candidate fails

1. Rank by closeness: most must-pass commands passing, then fewest failing tests. If they all
   pass and the leader only failed G3 (too weak), the closest is that leader.
2. One fix round on the closest, with its must-pass failures as the list, or, for a too-weak
   leader, the flaws and the 1-anchor gaps verifiers found on the top-weighted criterion.
3. Now passing: one verifier scores it alone; deliver as usual and say plainly that nothing
   passed the first time.
4. Still failing: merge nothing, keep its copy, report "Not done" ([output.md](output.md) §6)
   with one concrete next step and its cost.

## 7. When a verifier fails

No scores, scores without evidence, or it could not reach the candidates: re-run it once with
the problem named. Failing again: decide from the other verifier plus your own checks on the
top-weighted criterion, and say so in the report.
