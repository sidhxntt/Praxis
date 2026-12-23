<!-- construct-placeholder: temporary content, replace before release -->

# One page, five passes

Run the passes one after another on the same page: the look, the words, the touch, the sound, then the launch. This is the order, what each pass adds, and the whole run on one page. You need a page in git (a landing page, a pricing page, a booking flow) and Claude Code.

## Why the order matters

Each pass reads your code as it finds it. Run them out of order and the later one undoes the earlier one, or works on something that's about to change.

1. **The look (design).** The structure and the style come first. Everything after works inside them.
2. **The words (copy).** Rewrite inside the layout you chose. Words change the page less than a new layout changes the words.
3. **The touch (motion).** Motion goes on the parts that exist. Animate a section before it's final and you animate it twice.
4. **The sound.** Sound lands on the moments the motion pass just shaped: the press, the sheet, the confirm.
5. **The launch.** Write about the page that exists, not the one you meant to build.

Running several versions in parallel isn't a step. It's how you run one of the steps when one try would be a guess.

### Commit between passes

Every pass edits your code. Commit after each one:

```bash
git add -A && git commit -m "after the motion pass"
```

If the next pass makes it worse, you go back one step, not to zero. Ask Claude to do it: "commit this before we start the sound pass".

## Design, then words

### The look

Start from a real design, not a blank file. Read the taste for what you sell, look at three candidates, take one as a real file, keep your copy for now, and review it against the rubric with scores.

### The words

A page can look right and still say the wrong thing. Don't guess at better copy; go and find it:

1. **Read your page:** full-page shots on desktop and phone, and the copy in order.
2. **Study your competitors:** what they all say, so yours can say something else.
3. **Collect your buyers' words:** how real customers describe the problem, in their own phrases.
4. **Write the brief, then rebuild:** in your own code, with every change explained, and a before/after picture.

**Why words come second.** A new layout forces new copy. New copy rarely forces a new layout. So pick the design first, then write inside it. And when the copy pass asks to move a section, it's usually right: the order of a page is part of what it says.

**Keep it true.** Only use claims you can back. If it writes "trusted by 2,000 freelancers" and you don't have that number, that line goes. Read the whole change list.

## Motion and sound

This is the difference people feel and can't name: a press that answers, a sheet that settles, a confirm you can hear.

### Motion: five moves, everywhere they belong

| Move | What it is |
|---|---|
| Press | Buttons that give under your finger |
| Sheets | Panels that come in and settle |
| Toasts | News that arrives, then leaves |
| Page changes | Going somewhere, not a cut |
| Drag | Things that follow and let go |

Pick the app's feel, write the moves into your own code, then use the app in a real browser like a person and measure every move frame by frame. Compare before/after filmstrips.

### Sound: the moments that matter, not every click

Sound on everything is noise. Find the few moments that deserve it (pay, send, book, done), pick one sound world for the whole app, and wire it into your components, with matching haptics on phones.

- **One world:** keys, bell, wood, marimba or ceramic, cut from real instrument recordings. One per app, so it sounds like one product.
- **A real check:** click through the app in a browser and report silent buttons, double sounds, sounds on load and slow starts.
- Listen on a phone speaker, not only headphones.

**The order inside the order:** motion before sound. Sound lands on a moment; motion decides how long that moment is. Done the other way, the click fires before the press has finished.

## Versions, only where they pay

A swarm is several agents trying the same goal different ways, with checkers who didn't write the work judging it blind. It buys you choice and fresh eyes. It also costs several times one agent.

| Swarm it | Just ask one agent |
|---|---|
| The hero: the first screen decides the page | The footer, the FAQ, a form |
| The pricing section: three real ways to explain a price | Anything with one right answer |
| The headline, when the copy pass gave you two you like | A fix you could explain faster than you could brief it |

What makes a swarm worth it:

| Part | Why it matters |
|---|---|
| Checks fixed in advance | "Done" is decided before anyone builds, so nobody moves the goalposts |
| Blind verification | Checkers see A, B, C, never who made what |
| Private copies | Each version builds in its own copy of your repo, so they can't collide |
| The run record | Every claim in the final report points at what backs it |

**Make the versions actually different.** Three agents with the same brief converge. Give each a different library design to start from, and the versions really differ.

## The whole run, in order

1. **Look:** redesign [page] from the library. Taste first, take a real design, review it. Commit.
2. **Words:** rewrite the copy for [page]. We sell [what] to [who] in [where]. Read the change list. Commit.
3. **Versions:** only if one part is a guess: three directions for the [hero]. Commit the winner.
4. **Touch:** add the motion, open the filmstrips. Commit.
5. **Sound:** add the sound, listen on a phone. Commit.
6. **Review:** run the review on the whole page at 390 and 1440. Fix and score again.
7. **Launch:** write the launch post and email for [page]. Deploy, then post.

## One tiny experiment

Take a page you shipped last month. Run only steps 4 and 5 on it, motion then sound. Show the before and after to someone on your phone, without telling them what changed. Ask what's different, then which one they'd rather use.

One page. The look, the words, the touch, the sound. Commit after each. Swarm only what's a guess.
