---
name: web-design
description: "How to design, build and check web UI in this project: pages, sections, components, landing pages, pricing, forms, dashboards and app screens. Use when adding or changing anything a visitor sees, when a page looks generic or broken on a phone, when choosing layout, type, colour, images or motion, or when reviewing UI before it ships. Includes a script that takes screenshots at three widths and reports faults."
---

# Web design

The look of this project is written in `DESIGN.md` at the frontend root. This skill is how to work with it.

## 1. Size the request first

Do the work the request needs and no more.

| Size | Examples | Do |
|---|---|---|
| Small | A wrong colour, a misaligned button, a typo, one broken width | Find the cause, fix it, look at the changed part at 390 and 1440. Stop. No new ideas, no refactor, no change to `DESIGN.md`. |
| Medium | A new section, a form, a new state, one more page in the existing look | Read `DESIGN.md`. Do steps 3 to 7. Reuse what exists. |
| Large | A new landing page, a redesign, a new look | All steps. Agree on step 2 with the person before building, unless they told you to go ahead. |

If a small fix shows a larger problem, finish the fix, then name the problem in one sentence. Do not start on it.

## 2. Decide before drawing

Write these five lines before any markup. If you cannot fill one from the project or the request, ask once, with your best guess offered as the default.

1. **Audience:** who opens this, and what they already know.
2. **Action:** the one thing they should do here. Everything else on the page is quieter.
3. **Content:** the real facts available: product, price, limits, screenshots, proof. List what is missing.
4. **Idea:** one visual idea that comes from what the product does.
5. **Look:** what `DESIGN.md` already fixes, and what is still open.

Test the idea by swapping in another product's name. If the page still works, the idea is decoration; find another.
Ideas from the ten pages that ship with Praxis:

| Product | Idea |
|---|---|
| Forecasting | One coil: tangled at first, straight, then bent into the forecast line the visitor drags. |
| Image recognition | An eye. The word it looks away from goes out of focus. Each plan is an eye opened wider. |
| Security | Four metal letters and one switch. Only what is switched on is lime. |
| Medicine dosing | Loose cells gather into a capsule. A plan is how full the capsule is. |

App screens rarely need an idea of this kind. There, the idea is the order: what the person came to do is first and largest.

## 3. Start from what is there

- Read `DESIGN.md`: tokens in the front matter, then the prose, then `## Design decisions`.
- If the project has a landing-page template, keep its look. `DESIGN.md` describes it. New pages use its tokens, its `type-*` classes and its shapes, so page two reads as the same site.
- Change a template's own page through its props, or in its core file. The wrapper only starts and stops it.
- Look for a component before writing one. Extend a variant before adding a second button.
- If `DESIGN.md` is thin, propose the missing tokens, get a yes, and write them there before using them.

## 4. Real content first

Write the headings, labels, prices and error messages as plain text before layout. The layout has to hold the longest real string and the shortest one.

- A heading says something true about this product. "Pay by the prediction" works; "Simple, transparent pricing" could be anyone's.
- A button says what happens: "Start with Watch", not "Get started" beside three plans.
- Missing facts become marked placeholders: "Placeholder price", "Sample data". Never invent customers, quotes, logos, ratings or numbers. See [colour-and-images.md](references/colour-and-images.md#honest-placeholders).

## 5. Build

Semantic HTML first, then layout at 390 wide, then 768 and 1440, then colour and images, then states, then motion last.
Use tokens (`bg-primary`, `text-muted-foreground`), not hex values in components.

Load only the reference the task needs:

| Reference | When |
|---|---|
| [layout-and-type.md](references/layout-and-type.md) | Grid, spacing, type sizes, fonts, or the page looks generic |
| [colour-and-images.md](references/colour-and-images.md) | Tokens, contrast, dark grounds, pictures, placeholders |
| [motion.md](references/motion.md) | Anything that moves; the scroll film of the landing-page templates |
| [sections.md](references/sections.md) | Landing pages, navigation, pricing, forms, states, dashboards, app screens |
| [quality.md](references/quality.md) | Limits and checks: access, speed, sizes, metadata |

Easing curves and motion craft are in the `web-motion` skill, 3D scenes in `threejs`.

## 6. Look at it

Code that reads well can still look wrong. Serve the page, then run from the frontend folder:

```bash
node .claude/skills/web-design/scripts/look.mjs http://localhost:3000/ --out /tmp/look
```

If `.claude/` is at the repository root and the frontend is in a subfolder, give the path to the script and stay in the frontend folder: Playwright is looked up from there.

It opens the page at 390, 768 and 1440 wide, saves the first screen and the full page, and reports errors, failed requests, sideways scroll, missing alt text, headings, tap targets, small text and motion that ignores reduced motion. Exit code 1 means faults, 2 means it could not run. It installs nothing.

- **Open the screenshots.** The report cannot see an ugly page.
- Pinned or scroll-driven pages show long empty stretches in the full-page picture. Add `--stops 8` to save eight screens on the way down.
- For a screen behind a login or after a click, write a short Playwright script for that state.
- No Playwright and no permission to add it: open the page in the browser you have, at the same three widths, and say which checks you did by hand.

Ask of each picture, in this order:

1. With eyes half closed, what is seen first? Is it the thing from step 2?
2. Is the action visible without searching?
3. Does anything touch, overlap, clip or wrap badly?
4. Do edges line up? Are gaps inside a group smaller than gaps between groups?
5. Is 390 composed for a phone, or is it the desktop squeezed?
6. Could this page belong to any other product?

Fix the largest problem first, and look again. Two or three rounds are normal. If a fourth is needed, the layout is wrong, not the details: go back to step 2.

## 7. Record what was decided

Medium and large work ends in `## Design decisions` in `DESIGN.md`: settle the cells of its tables that the work decided, and add a line to its decision log, newest first:

```markdown
| Date | Decision | Why |
| --- | --- | --- |
| 2026-03-04 | Pricing is one card with a slider | The plans differ only in volume |
| 2026-03-04 | Orange marks the forecast and never carries text | 1.6:1 on the light ground |
```

Record a choice and its reason when the next person could undo it by accident. Skip what the code already says.
A changed token changes in two places: the front matter of `DESIGN.md` and the CSS that holds the theme.

## Definition of done

For small work, check the lines the change touches. For the rest, check all of them.

- [ ] `look.mjs` exits 0, or each remaining fault is named and explained to the person.
- [ ] You opened the screenshots at 390, 768 and 1440 after the last change.
- [ ] The first screen at 390 shows what this is and the main action.
- [ ] One primary action per section; each link and button leads somewhere real.
- [ ] Everything works by keyboard, with a visible focus ring.
- [ ] Text contrast is at least 4.5:1, large text and control edges 3:1.
- [ ] Empty, loading and error states exist wherever data or a form does.
- [ ] With reduced motion the page is still and complete.
- [ ] No invented proof. Placeholders are marked and listed in your reply.
- [ ] Only tokens from `DESIGN.md`; new ones are written there.
- [ ] The project's own checks pass (`AGENTS.md` names them).

Say what you checked and what you could not check. Do not write "works on all devices".
