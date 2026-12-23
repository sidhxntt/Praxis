<!-- construct-placeholder: temporary content, replace before release -->

# A landing page that converts

A stranger asks your page ten questions, in a set order. This is how to make the page answer them, and how to get Claude Code to do the rewrite.

You end with a first screen a stranger gets in five seconds, and a score out of 20 you can re-run after every change. You need your page (a link or localhost), Claude Code, and one person who has never seen it.

## Before and after

- **Before:** "Your time, reimagined." with two buttons, "Learn more" and "Get started". Five seconds in, the reader thinks: "is it... a calendar? for who?"
- **After:** "Online booking for independent barbers." Under it: "Clients book from your bio. No-shows pay a deposit." One button, "Set up my booking page", and under it: free trial · no card · what happens next.

The after version says what it is and for who, then what to press and what it costs.

## 1. The page is an argument, in order

A stranger reads your page top to bottom, one question at a time. Each block answers the question they have right there. The whole page has one job, is written for the reader, and works on a phone.

| # | Block | The question it answers | Checks |
|---|---|---|---|
| 1 | First screen: the promise (what it is, for who, what it gets them) and one button | "What is it, and is it for me?" | 1, 2, 3 |
| 2 | Proof strip | "Why should I believe you?" | 5 |
| 3 | Who it's for, and their problem | "Is this my problem?" | 1 |
| 4 | How it works, in 3 steps | "Is it hard to set up?" | 7 |
| 5 | Outcomes, with the product shown | "Show me, don't tell me." | 6 |
| 6 | Proof by the big claims | "Says who?" | 5 |
| 7 | The offer: price and doubts | "How much? What's the catch?" | 4, 7 |
| 8 | The ask, again, with the same button | "What do I do now? What does yes cost me?" | 3, 4 |

The check numbers match the ten checks in the checklist at the end, so a low score points at its block.

### The headings test

Read only your headings. They should tell the story: problem, outcome, how, proof, ask.

| Before: labels | After: claims |
|---|---|
| Features | No more empty Saturday slots |
| Integrations | Clients book from your Instagram bio |
| Testimonials | Set up in three steps |
| Pricing | Barbers who switched, in their words |
| FAQ | What it costs, and what if it's not for you |

## 2. The first screen

The first screen has one job: what it is, who it's for, what to press. Everything else waits below. How to check it:

1. **Open it at full width, then at phone width (390 px).** The phone is where most people from a post or an ad will see it.
2. **Cover everything except the headline, the line under it and the picture.** That is all a stranger reads before deciding to scroll or leave.
3. **Five seconds, then say it back.** What is it? Who is it for? What do they want me to do? If one answer needs a guess, the headline is your first fix.
4. **Better: show it to someone who has never seen it.** Write down their words. They are often a better headline than yours.

### Three shapes for the headline

Write all three, true to your product. Then pick.

- **A. Outcome:** the result, concrete. "Fill your empty chairs without answering a single DM."
- **B. Category + edge:** what it is and why it's different. "Booking for barbers that takes a deposit, so no-shows pay for the chair."
- **C. Pain:** the moment they feel the problem. "Lost another Saturday slot to a no-show?"

The line under it: who it's for, how it works in one sentence, and the proof or the edge. Under 25 words.

| Before | After |
|---|---|
| A slogan: "Your time, reimagined." | Says what it is: "Online booking for independent barbers." |
| An empty comparative: "The smarter way to manage appointments." | The actual difference: "Clients book from your Instagram bio. No-shows leave a deposit." |

### The swap test

Put your biggest competitor's name in your new headline. "Online booking for independent barbers" works for them too, so it is clear but not yet a reason. Add the edge only you have (shape B), taken from what your product really does.

## 3. Proof that's real, and one action

Proof answers "why should I believe you?" Put it right under the first screen, and again by the big claims and the ask.

**Counts:** named customers with a face and a role; a result with a number, in their words; a rating with its count and where it's from; logos of your visitor's peers.

**Barely counts:** a logo wall alone; first-name-only quotes; "loved by thousands" with no source; stars with no count; all of it below the third screen.

**Never invent it.** No made-up reviews, ratings, logos or "used by 2,000 teams". A fake proof line breaks trust the moment someone checks. A placeholder like [price] or lorem ipsum left on the page does the same. If you have no proof yet: your face and why you built it, a real usage count, a free tier they can try. Then message five users and ask for one line on what changed for them.

### One button, said plainly

1. **One primary button on the first screen.** Filled, the most contrasting colour on the page, used for nothing else. The second action becomes a text link.
2. **The label says what you get.** Verb + thing. "Submit", "Learn more" and a vague "Get started" always go.
3. **Right under it, small: what yes costs.** At least two of: what it costs (or that it's free), what they don't have to do, what happens next. Only what's true.
4. **The same button again.** After how it works, after the proof, at the end. Same words each time.
5. **Short form, lean top bar, no pop-up on arrival.** A sign-up asks 1 to 3 fields, a demo about 5 at most. Top bar: logo, 3 to 5 links, one button.

- **Before:** "Get started" and "Learn more" as two equal doors, vague labels, nothing about the cost.
- **After:** "Set up my booking page" as the button, "see how it works" as a text link, and under it: [free for X days] · [no card] · [what's next]. Your real terms only; leave off what isn't true.

## 4. Phone and speed, then the score

People tap your link from a post, on a phone. Check it there first.

| Threshold | What it means |
|---|---|
| Above the line | The main button sits above the fold on a 390 x 844 screen, with nothing covering it |
| 0 | Sideways scroll. Usually caused by one wide image, table or code block |
| 16 px | Body text, about this or bigger |
| 44 px | Button height, easy to tap |
| 2.5 s | Main content shows in under about this (LCP). Over 4 s is very slow |
| 0.1 | Layout jumps stay under this (CLS). Reserve space for images |

Speed is one run on your own connection: read it as "about".

Paste this into Claude Code:

```text
open my landing page at 390 x 844 and at 1440 x 900. check: is the main button visible without scrolling? any sideways scroll? body text under 16px? buttons under 44px tall? how long until the main content shows, and does anything jump? fix what fails without touching the copy. compress the hero image, lazy-load what's below the first screen, delay chat and analytics scripts. show me screenshots before and after.
```

### Score it

1. Open the page on desktop and phone, press the main button once, and score the ten checks in the checklist 0 to 2 each, quoting the page as evidence.
2. Do the top three fixes first, ranked: blockers, then risk at the yes, then persuasion, then polish. A headline rewrite rarely beats a missing phone button.
3. Fix it in the code, then score the new version from scratch and compare before and after. Do not push or deploy as part of this.

## 5. Rewrite it with Claude Code

Fill every [bracket] before you paste. That is where the thinking is. Paste this into Claude Code, in your site's folder:

```text
you are a conversion copywriter and a front-end engineer

what i want to achieve:
a page where a stranger from [a post / an ad / search] gets what it is, who it's for and what to press in five seconds, then [the one action: starts a trial / books a call / buys]
it's for [who, in their words], at the moment they [feel the problem]
the score found: [its three top fixes, or delete this line]

how it should feel:
"oh, this is for me" on arrival. small, safe, obvious at the button

the vision, top to bottom:
first screen: headline (what + for who + what it gets them), one line under it (25 words max), one button, the product at the moment it delivers
then: [my real proof] → the problem → how it works, 3 steps → outcomes → proof by the claims → [price] + [the 3 biggest doubts] → the same button

what i don't want:
no slogan that fits any company. no second button of the same weight, no pop-up on arrival, no buzzwords
never invent numbers, reviews or logos: a missing fact is a [slot]
don't change my price, my offer or what the page asks for. ask me

how:
read the code and the current copy first
write 3 hero options (outcome, category + edge, pain): headline, subhead, button label
swap test each with [my competitor]. fits them too? rewrite it
wait for my pick, then rewrite each section: current heading → new heading. my components and styles, no new look

the goal. it's done when:
the headings alone tell the story: problem → outcome → how → proof → ask
the button is on the first screen at 1440 and 390 wide, and repeats with the same label
under it, at least two of: what it costs, what they don't have to do, what happens next
every fact is one i gave you, or a [slot] on the list
no sideways scroll, body text ~16px, buttons 44px+, the build passes

review, before you say done:
screenshot both first screens, read them as a stranger for 5 seconds
read it as me (is every claim true?) and as the engineer (nothing broken or shifted)
then list each change in one line, and the [slots] i still need to fill
```

## The checklist

Print it. Tick it with your page open on a phone. Each check scores 0 to 2.

1. A stranger can say what it is and who it's for from the headline and the line under it, in five seconds.
2. The first screen promises a concrete result, and your competitor's name wouldn't fit in it (the swap test).
3. One filled button, on the first screen at desktop and phone width. Its label says what you get, and the same label repeats down the page.
4. Under the button: what yes costs. At least two of price or free, what they don't have to do, what happens next. Short form.
5. Real proof right under the first screen, and again next to the big claims and the final button. Nothing invented, no placeholders left.
6. The product shown doing the job, cropped so the key moment reads at a glance. No stock photos or abstract art.
7. The 3 biggest doubts answered where they come up: price visible or one click away, how it works in 3 steps, a FAQ in your customer's words.
8. One page, one job: 3 to 5 links in the top bar, no pop-up on arrival, side quests in the footer.
9. Headings tell the story read alone. More "you" than "we". Every buzzword replaced by what it does.
10. Works on the phone: no sideways scroll, text about 16 px, buttons 44 px, content shows in about 2.5 s, nothing jumps.

**Score ranges:** a page built in an afternoon usually lands at 3 to 8 out of 20. A polished SaaS page: 11 to 15. Most decent pages collect a lot of 1s, and a 20 is rare.

## One tiny experiment

Open your page on your phone and cover everything below the button with your thumb. Show it to someone for five seconds. Ask: what is it, who's it for, what would you press? Write their answer word for word. If it doesn't match your headline, try their words as the headline.

## After you ship

Score it again, and note today's sign-up rate first. The score is a judgment against a rubric. The real proof is that number in the weeks after.

Say what it is. Prove it's true. Ask once.
