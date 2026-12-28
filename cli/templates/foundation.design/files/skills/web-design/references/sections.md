# Sections and screens

Contents: [landing page](#landing-page) · [first screen](#first-screen) · [navigation](#navigation) · [features](#features) · [pricing](#pricing) · [questions and footer](#questions-and-footer) · [forms](#forms) · [empty, loading, error](#empty-loading-error) · [dashboards](#dashboards) · [app screens](#app-screens) · [dialogs and menus](#dialogs-and-menus)

Each part has a job. If you cannot say its job for this product, leave it out.

## Landing page

A page answers questions in the order a visitor has them:

1. What is this, and is it for me? (first screen)
2. Why does it matter? (one statement)
3. How does it work, or what does it do? (features, a demo)
4. Why should I believe it? (real proof, only if it exists)
5. What does it cost, and how do I start? (pricing, action)

Our ten pages need four parts and one line: hero, About, Features, Pricing, footer. That is enough to start with. Add a part when there is a question it answers.

- Each section is a different kind of thing. Three grids of cards in a row are one section three times.
- One section has one point. If the heading needs "and", it may be two sections.
- The same main action, with the same words, on the first screen and at the end.

**Check:** read only the headings, top to bottom. Do they tell the whole story? Delete each section in turn: what question is now unanswered?

## First screen

**Job:** say what this is, for whom, and what to do next, in about five seconds.

- A claim in plain words, one supporting sentence, one action. If there is a second action, draw it as a plain link.
- The product itself is visible: its screen, its object, its result. At 390 wide too.
- At 390x844 the title and the action are above the fold. Use `svh`, not `vh`, for full-height parts, so the browser's bars do not cover the action.
- No carousel. The second slide is content you decided not to show.
- One `h1`, and it is real text. If the title is a drawing, put the text beside it for assistive technology.

**Check:** show the top screenshot to someone, or read it cold. Can they say what is sold?

## Navigation

**Job:** show where I am and where I can go.

- 3 to 5 links, named after what is there. Use the words of the headings.
- Mark the current item with `aria-current` (`page` for a page, `true` for a section in view), and make it visible with more than colour.
- `<nav aria-label="…">`, a list of real links, and a "Skip to content" link as the first focusable element.
- A sticky bar takes little height. Anchored sections need `scroll-margin-top` of at least that height, and the bar must not cover a focused element (WCAG 2.4.11).
- On a phone: up to four short links fit in a bar at the bottom, above the safe area (`padding-bottom: env(safe-area-inset-bottom)`, with `viewport-fit=cover` in the viewport tag). More go into a menu: a `<button>` with `aria-expanded`, Escape closes it, focus returns to the button.
- In a single-page app, a route change moves focus to the new `h1` and updates the title.

**Check:** Tab through it. Press each link, and confirm that it lands with the heading visible.

## Features

**Job:** show what it does well enough that the visitor can picture using it.

- 3 to 5 points. Each has a verb and a result: "Drag the marker to any day", not "Powerful insights".
- Show each point with its own small instrument, screen or diagram. An icon in a circle shows nothing.
- Something the visitor can operate is worth more than a description. Our pages use native controls for it: a range to drag through a quarter, five switches that filter a log, three buttons that ask the robot a question.
- Give the most important point the most space.

**Check:** cover the text. Do the pictures still say something? Cover the pictures. Does the text?

## Pricing

**Job:** let someone find their plan and see what they will pay.

- State the price, currency, period, and what is counted: "$49 a month, 100,000 images". Say what happens above the limit and how to cancel.
- Show what grows from plan to plan. Repeat no feature that all plans have; say once that every plan has it.
- Plans that differ only in volume are one plan with a slider.
- A recommendation needs a reason: "for a team of up to 10", not "Most popular", unless it is true.
- One main button that names the choice ("Start with Watch"), or one button per plan. Not both.
- A choice among plans is a radio group. Use native `<input type="radio">` in a `<fieldset>`: arrow keys and announcements come free. If you must build one, follow <https://www.w3.org/WAI/ARIA/apg/patterns/radio/>.
- A slider is `<input type="range">` with `aria-valuetext` in words ("30,000 predictions, Team plan, $80"). Anything that can be dragged also works with a tap or keys (WCAG 2.5.7).
- Monthly or yearly: show what is really charged ("$480 billed once a year"), not only the smaller number.
- Prices come from the person. Until then they are marked as placeholders.
- The price on the page and the price at the checkout come from one source.

**Check:** pick a plan by keyboard only. Read the numbers for each plan aloud: is anything a surprise later?

## Questions and footer

- A list of questions only if people really ask them. `<details>` and `<summary>` need no script.
- Footer: legal links, contact, the name of the company. One line can be enough.
- The end of the page repeats the action once, in one sentence.

## Forms

**Job:** get what is needed, with the fewest fields and no lost work.

- Ask only for what this step uses. Each optional field needs a reason to be there. Mark the optional ones "(optional)".
- One column. Label above the field, always visible, linked with `for`. A placeholder is an example, never the label.
- Right `type`, `inputmode` and `autocomplete` (`email`, `username`, `new-password`, `current-password`, `one-time-code`, `name`, `street-address`). Paste always works. <https://web.dev/articles/sign-in-form-best-practices>
- Field height 44px or more, text 16px or more.
- Check a field when it is left, not on each key. Once it has shown an error, check on each key so the error goes away as soon as it is fixed.
- An error stands beside its field, says what is wrong and how to fix it ("Enter a date after 1 March"), and is linked with `aria-describedby` and `aria-invalid`. Not by colour alone.
- On a failed submit, move focus to the first wrong field, or to a summary at the top when there are several. Keep everything that was typed.
- The button says the action ("Create account"). Leave it enabled; if something is missing, say what. After the press show progress and ignore a second press.
- Server errors have a place in the form too: name already taken, network gone, session ended.
- Success is stated in words where the person is looking, with the next step.
- Validate on the server as well. The browser's check is a courtesy.
- Money, legal steps and deleting data: allow undo, or show a summary to confirm (WCAG 3.3.4).

**Check:** submit it empty, with one wrong field, with very long input, with the network off, twice quickly, and by keyboard only.

## Empty, loading, error

Every view that shows data has at least five states: loading, empty, some, very many, failed. Build them together with the view.

| State | Shows | Rules |
|---|---|---|
| Loading | The shape of what will come | Nothing for the first 200 ms or so, then a skeleton with the same size as the content, so nothing jumps. After about 10 s say that it takes longer. |
| Empty, first time | What this list is for, and how to add the first item | One sentence and one button. No sad illustration. |
| Empty after a search or filter | What was searched, and a way back | "No orders for 'blue'. Clear the filter." |
| Partly failed | What did load, and what did not | Keep the good part. |
| Failed | What happened, whether data is safe, and what to do | Plain words and a "Try again" button that works. A technical code small at the end. |
| No access | Why, and who can give it | Not a blank page, not a false "not found", unless security needs it. |
| Offline or old | The last data with its time | "Last updated 14:20" |

- Announce changes that do not move focus: `role="status"` for results and saves, `role="alert"` for failures. The element must exist before its text changes. <https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Roles/status_role>
- Update at once when an action rarely fails, and undo it visibly when it does.

**Check:** force each state (a delayed response, an empty list, a 500, a list of 1,000 items, a 200-character name) and take a screenshot of each at 390 and 1440.

## Dashboards

**Job:** answer the question the person opens it with. Write that question at the top of your plan.

- The answer comes first and largest, with its comparison: "42 orders, 6 more than last Tuesday". A number without a comparison is decoration.
- At most 4 or 5 main numbers. The rest is one click away.
- One period and one filter apply to the whole screen, or the scope is written on each part.
- Choose the chart by the question: change over time, a line; comparison, bars from zero; parts of a whole, a single stacked bar or a table; one value, just the number. No pie with more than three parts, no 3D, no second vertical axis.
- Label lines directly rather than in a legend. Name the unit. Series differ by more than colour, and lines have 3:1 contrast with the ground.
- A chart has a title that says what it shows, and its data is available as text or a table.
- Tables: text left, numbers right in tabular figures, header row stays visible, sort state shown with `aria-sort`, row actions reachable by keyboard. On a phone show the two or three columns that matter and open the rest, or scroll the table inside its own box, never the page.
- Density is fine here: row height 36 to 44px, body 14px. Keep decoration out.
- Live data does not move under the pointer. Collect updates and offer "12 new".

**Check:** with real data volumes, can you answer the main question from the screenshot in five seconds? What do zero, a negative number and a missing day look like?

## App screens

**Job:** let someone finish a task and know it is done.

- One main task per screen, its action in a constant place, named by a verb.
- Use the common pattern: list and detail, settings as rows, a wizard only for steps that depend on each other.
- Show where I am (title, breadcrumb below the second level) and keep my place: filters and tabs live in the address, scroll returns after going back.
- Save as I go, or warn before unsaved work is lost.
- Destructive actions stand apart, name the thing ("Delete 3 invoices"), and offer undo. A confirmation is for what cannot be undone.
- The interface uses the look of `DESIGN.md` more quietly than the landing page: same tokens, smaller type, no large movement.
- The shell on a phone: at most five places in a bottom bar, the rest under "More".

**Check:** do the main task from start to end by keyboard, then at 390. Count the steps and remove one.

## Dialogs and menus

- A dialog is for a short decision that must be made now. A long form is a page.
- Use `<dialog>` with `showModal()`, or the project's own component. It must: take focus when it opens, keep Tab inside, close on Escape, return focus to what opened it, and have a name. <https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/>
- On a phone it fits the height with the keyboard open, and its buttons stay reachable.
- A tooltip never holds the only copy of something needed, and never a link.
- For tabs, menus, comboboxes and accordions, take the keyboard behaviour from <https://www.w3.org/WAI/ARIA/apg/patterns/>. Take native elements first: a `<select>` that works beats a custom one that nearly does.
