<!-- construct-placeholder: temporary content, replace before release -->

# The prompt book

Every design in a good library is a stack of decisions a designer made on purpose: a typeface and its scale, five hexes with one job each, a curve, a beat of motion, what the phone does. These prompts let you take those decisions, all of them or just one, and put them on your own thing.

## 1. What you're copying

A library design isn't a template. It hands you its decisions in two forms: **code**, the finished file, and **prompt**, the same design written out in words and numbers. Code gets you the design today. The prompt lets you take one decision off it and leave the rest.

| What you copy | What you get | Reach for it when |
|---|---|---|
| Code + prompt | The job written out for your AI (save it, fetch its pictures, make it yours, check 1440 and 390), the file, then the rebuild brief | You want this design in your project, today |
| Code | The one React file, as it is. React is its only import; its CSS lives inside it | You'll place it yourself, or feed it to a play |
| Prompt | For websites and apps: the rebuild brief. The whole design in words, no code | Another stack, another business, or only some of it |
| Settings | For components: set the knobs first. They ride along with the code as "use it with these settings" | You want it tuned before it lands |

### Inside a rebuild brief

A rebuild brief for a full site can run to about 11,000 characters. Here is what to do with each part, using a support-agent site as the example:

| Tag | Part | Example and what to do |
|---|---|---|
| Swap | What it is, for whom | "The buyer is a head of support... tone: calm, exact, a little dry." This paragraph becomes yours first. |
| Keep or take | Type | "Schibsted Grotesk 700-800, tracking -0.05em, line height 0.84. Martian Mono for every label." Sized in container units, so it holds at any width. |
| Swap the accent | Colour tokens | "Signal vermilion #ff4b1f has one job: what needs attention." Keep the structure, change the hex, keep the job. |
| Keep | Hero, and its motion | The brief calls it "the signature". It's the reason you picked the design. |
| Refill | Sections | Four, on alternating grounds. Keep the rhythm, put your story in them. |
| Reshoot | Imagery | How its pictures are lit and cropped. Same direction, your subject. |
| Keep | Phone, access and care | The 390 layout, reduced motion, contrast. The part people skip and visitors feel. |

### The brand card

Write it once, paste it under any prompt in this book.

```text
MY BRAND
name: [Ledgerly]
in one line: [invoices that chase themselves]
who it's for: [freelancers who hate chasing payments]
the one thing a visitor should do: [start a free trial]
how it should feel, in three words: [calm, exact, a little expensive]
one colour: [#1f4d3a]. everything else stays the design's neutrals.
pictures: [real ones in /public/photos], or none yet: leave marked slots.
proof I can use: [1,400 invoices sent in the beta]. invent no numbers, logos or quotes.
```

## 2. Five plays with a copied design

Paste these into Claude, Cursor, Codex or any AI that writes code. Fill the [brackets], and add your brand card under each.

### Play 1: Make it yours

The fastest. Change three things, leave the craft alone. Uses code + prompt.

```text
[paste what you copied] + my brand card
change only three things: the words, the accent, the pictures.
layout, type scale, spacing and motion stay exactly as the file has them.
write the copy first and show it to me before you touch the file.
done means: it builds, I see it at 1440 and 390, reduced motion is calm.
```

### Play 2: Same bones, another business

A site you love, for a product it was never made for. Uses the prompt.

```text
below is the rebuild brief of a design. build it again for my business.
1. rewrite "what it is, for whom" for me. show me that, then wait.
2. keep type, hero layout, hero motion and phone exactly as written.
3. keep the sections' rhythm and grounds. refill them with my story.
4. the hero's signature move becomes [my product doing its one job].
5. the accent becomes [#hex]. recompute the text on it by contrast.
6. no invented numbers, logos or testimonials. a marked slot instead.
[paste the brief] + my brand card
```

### Play 3: The mix

One design's surface on another's structure. Pick them from different tastes: two from the same one just average out. Uses two prompts.

```text
two rebuild briefs below. don't build yet.
from brief A take only: type and colour tokens.
from brief B take only: the hero, the layout, the motion, the phone.
where they disagree, B wins on space and movement, A wins on surface.
write the merged spec under B's headings, every face, size and hex in.
then build from the merged spec, not from either brief.
A: [paste brief A] B: [paste brief B]
```

### Play 4: Another stack

SwiftUI, Compose, Vue, Framer. The brief is in numbers, so it ports.

```text
rebuild this natively in [SwiftUI] from the brief below. no web view.
same type scale converted to [pt], same hexes, same radii.
map every animation to the platform's own springs and list each mapping.
end with what you couldn't match one to one, and why.
[paste the brief]
```

### Play 5: The taste, not the page

The one that pays off longest. Three designs become your project's rules. Uses three prompts.

```text
read these three briefs. build nothing.
write DESIGN.md for my project: faces and scale, colour tokens with one job each, radii, shadows, motion cadence, how pictures are shot, and five things this project never does. every rule names the brief it came from.
from now on every screen follows DESIGN.md. if I ask for something that breaks a rule, tell me before you build it.
[paste x 3]
```

Websites and app screens have a prompt. Components have code: see section 4.

## 3. Ask the library

When Claude can search the library directly, you copy nothing: it reads the library's taste and writes the real file into your project. These are the sentences that steer it best.

| You want | Say |
|---|---|
| A direction before any layout | "Before anything, read the library's taste for my brief. Tell me the one header archetype and the two styles that fit, and which designs carry them." |
| Candidates, not the first hit | "Search the library for [a calm hero for a finance app]. Show me three and the idea of each before you pick." |
| One design's DNA | "What are [this design]'s faces, hexes, radii and curves, and what did it teach?" |
| The real file | "Take [this design]. Run its install commands, don't retype. Render it untouched once before you change anything." |
| A site you saw somewhere | "Here's a screenshot of a site I like. Read the guide on working from a reference, then find the nearest designs in the library." |
| An app screen on iPhone | "Take [this screen] with its prompt, read the SwiftUI guide, and build it in my Xcode project." |

### Whole job: a landing page in one evening

```text
build a landing page for [ledgerly: invoices that chase themselves] + my brand card
one hero from the library and three components, each driven a different way (a press, a drag, a scroll). after the hero, five short sections, each a different kind of thing, on two alternating grounds, ending on a scene.
review it at 390 and 1440 against the review rubric and show me the scores.
```

### Whole job: upgrade a page you already have

```text
read [app/page.tsx]. using the slop list, list every place this page looks generated. for each one, name the library design that solves it.
replace them one at a time, the worst first, keeping my words and my data.
score it against the review rubric before and after.
```

### Why the order matters

Taste before layout, three candidates before one, the real file before any change, the review before "done". Skip the first and you get the average. Skip the last and you find out from a client.

## 4. Components, and when it drifts

A component's code + prompt leaves one bracket open on purpose: where it goes. Fill it with a real place ("the delete button on project settings"), not "somewhere it fits". Then use these two.

### Lift the motion, keep your look

Uses the code.

```text
here's a component from a library. don't install it.
read how it answers a press, a hover and a drag: the timing, the curve, the weight.
write those as motion tokens in my theme.
apply them to my [buttons, tabs, cards] without changing how they look.
list each token and where it came from.
[paste]
```

### Three that belong together

```text
my screen is [a checkout].
search the library for three components for it, each driven a different way: one press, one select, one loading.
before you install, check they share one radius, one ink and one curve.
where they don't, adapt them to [the first one].
show me all three in place.
```

### When it drifts, say this

| If the AI... | Say |
|---|---|
| types a long design out by hand | "Stop. Run the install commands, or paste the file as it is. Don't retype it." |
| "cleaned up" the motion | "Diff against the original and restore every timing, curve and shadow you changed." |
| fell back to a system font | "Load the brief's faces exactly, and show me a screenshot where they rendered." |
| wrote "elevate your workflow" | "Rewrite it using the copy guide. Every line only my product could say." |
| invented a number or a logo | "Remove every number, logo and quote I didn't give you. Leave a marked slot." |
| shrank the desktop onto a phone | "Rebuild the phone from the brief's phone section at 390. It's its own layout." |
| said done with no picture | "Screenshot 390 and 1440, run the review, show me the scores." |

The decisions are already made, by hand, in the library. Your job is to pick the right ones and say which you're keeping.
