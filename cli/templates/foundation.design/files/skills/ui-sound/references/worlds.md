<!-- construct-placeholder: temporary content, replace before release -->

# The five worlds

Pick one per app. Each world is one instrument family, in one key, at matched loudness, so every sound in the app belongs together. `sounds/manifest.json` has each world's label, character, files, duration, peak and loudness.

## keys

A soft felt upright piano. Round, close, warm, calm.

Fits: finance, budgeting, banking, notes, journaling, writing, reading, wellness, meditation, therapy, health records, calm productivity.
Signals: muted or warm colours, serif or soft type, calm copy ("You're all set"), adult audience, trust matters.
Example apps: a budgeting app, a journal, a meditation timer, a bank's mobile app, a writing tool.
Has all 7 moments, including `open`.

## bell

Glockenspiel and metal bells. Bright, clean, delightful.

Fits: consumer and social apps, messaging, productivity and to-do apps, calendars, shopping, travel, creative tools for a broad audience.
Signals: bright or saturated colours, rounded UI, friendly copy with some energy, a "delight" brand, lots of small wins (task done, message sent).
Example apps: a to-do app, a social feed, a chat app, a calendar, a photo app.
Has all 7 moments, including `open`.

## wood

Log drums and claves. Dry, tactile, quick.

Fits: tools, developer tools, dashboards, admin panels, analytics, terminals, editors, trading, games with a tactile feel.
Signals: dense UI, dark mode, monospace or neutral type, terse copy ("Deployed", "3 errors"), power users, many clicks per minute. Short sounds matter here.
Example apps: a deploy dashboard, a CRM, a code review tool, a project tracker for engineers, a puzzle game.
No `open` sound: sheets and modals get a soft haptic only. That suits tools, where panels open often.

## marimba

A rosewood marimba. Round, playful, friendly, the most musical of the five.

Fits: kids, learning, fitness, habits, streaks, food and recipes, pets, games, family apps.
Signals: playful colours, illustrations or mascots, encouraging copy ("Nice! 5 days in a row"), streaks and rewards.
Example apps: a habit tracker, a language-learning app, a workout logger, a recipe app, a kids' reading app.
No `open` sound: haptic only for sheets and modals.

## ceramic

Real struck ceramic, recorded by hand. Dry knocks, a resonant tock, a few rings that hang in the air. Not a melody: no notes in a key, so it never sounds like a jingle.

Fits: design tools, studios, portfolios, premium consumer apps, home and interior, food and coffee, craft and handmade brands, anything that wants to feel physical and quiet rather than musical.
Signals: editorial or minimal design, lots of white space, natural or neutral colours, photography of real objects, short and confident copy.
Example apps: a design library, an interior-design app, a coffee subscription, a ceramics shop, a photo editor.
Has all 7 moments, including `open`:
- tap: knock. toggle: pip. send: duet. success: a low tock under the halo ring. error: two thuds. notify: rim, then glaze. open: drip.

### The ceramic library

`sounds/ceramic/library/` has every recorded take, named. Use them only in a ceramic app, only for a real moment the 7 do not cover (a reward, a streak, a card landing, a drag dropping into place), and never for hover, scroll or typing.

| name | takes | what it sounds like | good for |
|---|---|---|---|
| knock | 8 | a short, dull knuckle on ceramic | taps, card select |
| tock | 7 | a resonant low knock that rings for a beat | a drop into place, a confirm with weight |
| thud | 5 | a low, damped knock with no ring | errors, a disabled press |
| drip | 2 | a quick knock that glides down | opening a sheet, a drop |
| pip | 1 | a tiny high ping | toggles, a checkbox |
| halo | 1 | a long bright ring | success, a milestone |
| rim | 1 | a struck rim with stacked overtones | notifications |
| glaze | 1 | a glassy tonal ring | a second notify layer, a reveal |
| duet | 1 | two tones, the second higher | sent, posted |
| flick | 1 | a short airy two-tone | a swipe action completing (not the swipe itself) |
| slip | 1 | a knock that slides down | undo, dismiss |
| clink | 1 | two quick taps | copy, duplicate |
| chip | 1 | a knock with a bright ring on top | a reward, an unlock |
| rasp | 1 | a short broadband scrape | delete, clear (use sparingly) |

## How to choose

1. Read the brand: colours (tailwind config, CSS variables, asset catalog), fonts, logo, the landing copy, the App Store description if present.
2. Ask: who uses it, and how often do they click? Many clicks per minute favour wood. Few, meaningful actions favour keys. A product that should feel physical rather than musical favours ceramic.
3. If two fit, pick the calmer one. A sound that is a little too quiet ages better than one that is a little too much.
4. Say the choice and the reason in one line. The user can switch with `/sound <world>`.
