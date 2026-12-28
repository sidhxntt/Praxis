---
name: brand
description: Works out the identity of the product - what it is and for whom, name check, tone of voice, wordmark or logo, favicon, colour palette and typefaces - and records it in DESIGN.md. Use when the project has no brand yet, when a template's sample name or look has to become the owner's own, or when asked for a name, logo, icon, palette, fonts, tagline or tone of voice.
---

# Brand

The result is not a presentation. It is a filled-in `## Design decisions` section in `DESIGN.md`, a changed set of tokens, a few SVG and PNG files, and words the site can use.

## Before you start

1. Read `DESIGN.md` at the frontend root: its front matter (tokens) and `## Design decisions`. A filled cell there is settled. Do not reopen it unless the owner asks.
2. Read what the repository already says about the product: the README, `package.json`, `praxis.config.json`, page copy, route names, the data model, existing logo files.
3. Decide which case this is:

| Case | What to do |
|---|---|
| Nothing exists yet | All eight steps below |
| A landing-page template is in place, and the owner likes it | Keep its colours, type and motion. Do steps 1 to 4, replace the sample name, texts and claims, then make the wordmark and icons |
| A template is in place, but the owner wants a different look | All steps. Read the "Customising the landing page" part of `DESIGN.md` first: some of the look is in pictures or film that tokens cannot change |
| A brand exists outside the repository | Ask for the logo files, colours and fonts. Record them, check contrast and licences, and do not redesign |
| Only one thing is wanted, such as a favicon | Do that step, using the recorded decisions |

## What to ask the owner

Ask only for what the repository cannot tell you, in one message, with your best guess beside each question so the owner can answer "yes". Usually that is:

- Who is the first customer, and what do they use today instead?
- What is the one action a visitor should take?
- Is the name fixed, and is a domain already owned?
- Which claims are true and can be shown to be true?
- Is there anything the brand must not look or sound like?

If nobody can answer, continue with your guess and mark the cell in `DESIGN.md` as a guess. Never invent customers, numbers, awards or quotes to fill a gap.

## Order of work

Later steps depend on earlier ones, so do not start with the logo.

1. **What it is and for whom.** One sentence. See [words.md](references/words.md).
2. **What makes it different.** One thing a customer could check. If a competitor could say the same sentence, it is not yet the difference.
3. **Name check.** Domain, package registry, trademark offices. It is a first check, not legal advice. See [words.md](references/words.md).
4. **Voice.** Three rules with a do and a don't for each, then a headline and the main button label. See [words.md](references/words.md).
5. **Wordmark or logo.** Start with a wordmark. Add a symbol only if a square place needs one: a favicon always does, and a single letter is often enough. See [mark.md](references/mark.md).
6. **Colour.** One brand colour, neutrals, and a stated job for each token. See [colour-and-type.md](references/colour-and-type.md).
7. **Type.** One family, or two with separate jobs. See [colour-and-type.md](references/colour-and-type.md).
8. **On the site.** Put the choice into the tokens, header, footer, icons, page titles and share image, then look at it.

## Offer directions, then let the owner choose

After steps 1 to 4, offer two or three directions. The owner chooses; you recommend one and say why.

Each direction fits on one screen and has the same parts, so they can be compared:

- a name of two or three plain words, for reference only
- the idea in one sentence, tied to something true about the product
- the wordmark, as SVG
- the palette, with the job of each colour
- the typefaces and their licences
- a real headline and button label for this product, in its voice
- what it is good at, and what it costs or risks

**Clearly different** means they differ in at least three of these: light or dark ground, hue family, type class (sans, serif, mono, slab), density, corner shape, tone of voice, kind of pictures. Three blues with the same sans-serif are one direction.

Test each direction before showing it:

- Cover the name. Could it belong to any other company in this field? Then make one part more specific.
- Say where each choice comes from. "It looks modern" is not a reason. "Tickets are printed in monospace, so numbers are too" is one.
- Check contrast and font licences now. Do not offer something you would have to withdraw.

Show directions as something visible: one throwaway HTML file outside the source folders, or a temporary route, with the same small page header in each direction. Delete it after the choice.

If the owner mixes parts of two directions, build the mix and show it once more before recording it. If you were told to work without questions, choose the direction you recommend, record that you chose it, and list the others in your report.

## Record the choice

In `DESIGN.md`:

1. Fill in the tables under `## Design decisions`. Remove the italics from each cell you settle. Leave "To decide:" where nothing is decided.
2. Change the tokens in the front matter: `colors`, `typography`, and `rounded` or `motion` if the direction changes them.
3. Change the same values in the theme CSS file, which holds the tokens as CSS variables, and in any table in `DESIGN.md` that repeats them.
4. Add a line to the decision log: today's date, the decision, and why. For a change, add a new line. Do not edit old ones.

Then on the site:

- Put the wordmark in the header and footer, using one component or file.
- Add the icons, page title pattern, description and share image. [mark.md](references/mark.md) lists the files.
- Search the source for the old or sample name and for the template's sample claims, and replace them.
- Keep the licence file of every font next to the font.

## Check before you finish

- [ ] The one-sentence description, the difference and the main action are in `DESIGN.md`, and the home page says the same.
- [ ] The name checks are recorded with their date and links.
- [ ] Text contrast is at least 4.5:1 (3:1 for large text) in every theme the site has.
- [ ] The wordmark is readable at its smallest size on the site, and the icon at 16 by 16 pixels.
- [ ] The mark works in one colour, on light and on dark.
- [ ] `DESIGN.md` and the theme CSS hold the same values.
- [ ] No sample name, invented number or placeholder text is left. Search for them.
- [ ] You looked at the home page at 390 and 1440 pixels wide.
- [ ] The project's own checks pass (`praxiflow verify`, or the commands in `AGENTS.md`).

Report the choice, the files changed, and what is still open, above all any name conflict or font licence the owner must settle.
