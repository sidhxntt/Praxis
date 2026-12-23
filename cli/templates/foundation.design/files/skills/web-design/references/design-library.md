<!-- construct-placeholder: temporary content, replace before release -->

# Design with a library

Claude designs the average when you leave it alone. Working from a library of hand-made designs, and the taste behind them, fixes that. This is the order of work, the look to refuse, how to build a client site from a template, and how to review before you say done.

## The one rule that makes it work

When a design comes with install commands and Claude has a shell, Claude runs the commands. It never retypes the code. A retyped design is a slightly worse design: a curve gets rounded, a shadow drops, a font falls back. If you see it typing out a long file by hand, stop it and say "run the install commands".

## The order of work

The order is the whole trick: taste before layout, words before boxes, the real file before any changes, the review before "done".

1. **Taste.** Read the library's taste with your brief. Choose one header archetype and at most two styles. Design from that, not from the average.
2. **Search.** Find three candidates. Pick by idea, not by category: a finance product can take a travel hero if the idea fits.
3. **Guide.** Read the process guide for what you're building. If you show a site you like, read the guide on working from a reference too.
4. **Take.** Take the real design file and run its commands. Render it untouched once before you change anything.
5. **Make it theirs.** Their words, their one colour, their photos, through the props. Don't rebuild what already works.
6. **Review.** Run the slop scan and the rubric. Fix and score again. At least two rounds.

### The brief to paste

Fill the brackets, keep the rest.

```text
build the landing page for [ledgerly, invoicing for freelancers].
who it's for: [freelancers who hate chasing payments].
in ten seconds a visitor should [get that invoices chase themselves] and [start a trial].
it should feel [calm, exact, a little expensive]. sites i love: [stripe press, linear].
what exists: [logo in /public, brand colour #1f4d3a, real copy in docs/copy.md].
read the library's taste first, find three candidates, read the process guide, then take the real design file and run its install commands. no invented numbers, logos or testimonials. review it against the rubric and show me the scores.
```

### When it drifts, say this

| If Claude... | Say |
|---|---|
| picked the first result in the right category | "read three candidates and tell me the idea of each before you pick" |
| is typing a long design file out by hand | "stop. run the install commands" |
| says done without a screenshot | "render it at 390 and 1440, run the review, show me the scores" |

## The look you refuse

Slop isn't ugly. It's the average: every decision left at its most likely value. A visitor spots it in a second, and so does a client.

The average looks like this: a warm off-white ground, a terracotta button, a light serif, three soft cards with line icons, and a headline that fits any company ("Crafted with care, built for you. We help businesses grow with thoughtful solutions tailored to your needs."). A designed version shows one person doing the job, in real light; the headline says the trade; a live status pill (for example "2 plumbers available"); one blue.

The tells, by name:

- Cream, stone or beige ground with an orange accent
- A light high-contrast serif, or the default grotesk
- A soft rounded card for every section
- Line drawings standing in for photographs
- The category colour: green for money, violet for AI
- "Crafted", "seamless", "elevate", "unlock"

What to do instead:

- A scene with one living subject: a person, two hands, an object
- A typeface the library's designs really use, read from those designs
- Sections that are each a different kind of thing
- Real photographs, directed like a shoot
- One colour, chosen against the category
- The words the customer would use

### Name the default before you start

Add one line to your brief: what the top three competitors share. "Every plumber's site is a blue header, a van photo and a phone number in a box." Now Claude has something to refuse.

## A client site from a template

The trades are what most people build for clients: a plumber, a dentist, a law firm, a salon, a restaurant. Each trade's visitors need something first. For example, an electrician's site leads with a callback form in the hero, from-prices and an EV quote; a law firm's site with practices, results, people and a consultation.

A local-business template is the whole page, and it scrolls. Take all of it: keep its sections and its working widget (the price counter, the booking, the estimator), and change every fact.

| Replace | With |
|---|---|
| Name, city, phone, hours | Theirs, from their current site or their Google listing. Read it, don't retype it from memory |
| Services and prices | Their real list. No price you weren't given: write "from" only if they quote one |
| Photographs | Theirs. None yet? Keep the template's as stand-ins and hand them a shot list |
| Reviews, ratings, years, logos | Only real ones, with the source. None? Cut the block. Never invent proof for a real business |

### The prompt

```text
make a site for [northside plumbing, leeds]. their current site is [url].
read the library's taste for the trade, then take the nearest local template. keep its sections and widget, replace every fact with theirs. anything you can't find, mark as a placeholder. no invented reviews. review it before done.
```

## Review before you say done

"Looks good" from the agent that built it means nothing. The review is a scan for the tells and a rubric Claude has to score with evidence.

- **Scores 1 to 5** on every line of the rubric, each with one sentence pointing at something you can see. A 3 is clean and correct. A 4 would ship at a top studio. A 5 goes in a portfolio.
- **2 to 4 rounds:** scan, score, fix, again. At least two, at most four.
- **6 widths to look at:** 390, 768, 1280, 1440, then 320 and 1536 x 864.

### Fresh eyes grade harder

If Claude can start a sub-agent, give it only the screenshots, the brief and the rubric. The agent that wrote the page is the worst judge of it. Ask for this by name: "score it with a fresh sub-agent".

## One tiny experiment

Build the same page twice: once with a plain prompt, once with the brief above and the library. Put the screenshots side by side and show them to someone who doesn't know which is which. Ask which one they'd pay for.

Taste first. Take the real file. Change the facts, not the design. Score it before you ship it.
