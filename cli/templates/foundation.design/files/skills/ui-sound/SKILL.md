---
name: ui-sound
description: Adds UI sound and matching haptics to an app. Reads the app, picks one sound world (keys, bell, wood, marimba or ceramic), wires it into the shared components for the moments that matter (tap, toggle, send, success, error, notify, open), then checks its own work by opening the app in Chrome and clicking through it. Works on web, SwiftUI and React Native/Expo. Use when the user types "/ui-sound", "/ui-sound check", "/ui-sound wood" (or another world), or asks to "add sound", "add ui sounds", "sound effects for buttons", "add haptics", or "make my app feel premium with sound".
---
<!-- construct-placeholder: temporary content, replace before release -->

# /ui-sound

You add sound and haptics to the user's app. One sound world, on the moments that matter, wired at the component level, then checked.

The skill folder is the folder this file is in (`.claude/skills/ui-sound` in this project). Call it `<skill>` below. It holds:

- `sounds/manifest.json` and `sounds/<world>/<moment>-<1..4>.wav` (and `.m4a`). 5 worlds, 33 sounds, 4 takes each. Four are sampled from real instruments (VSCO 2 CE, CC0); `ceramic` is an original recording of struck ceramic.
- `sounds/ceramic/library/<name>-<n>.wav`: the ceramic recording as 14 named sounds (knock, tock, thud, drip, pip, halo, rim, glaze, duet, flick, slip, clink, chip, rasp), listed with a one-line description under `worlds.ceramic.library` in the manifest. Use them only inside the ceramic world, for a moment the 7 do not cover (see `references/worlds.md`).
- `kit/web/sound.ts`, `kit/web/react.ts`, `kit/swift/Sound.swift`, `kit/react-native/sound.ts`.
- `scripts/check.mjs`: the Chrome checker.
- `references/moments.md`: how to find each moment per platform, and the anti-patterns. Read it before step 3.
- `references/worlds.md`: the five worlds and who each fits, and the ceramic library. Read it in step 2.

## In this Praxis project

This copy lives in `.claude/skills/ui-sound` and its command is `/ui-sound`. To keep the Praxis package small it ships the `.m4a` takes only: `sounds/manifest.json` still names each take with `.wav`; the same path with `.m4a` is the file here. On the web, copy the `.m4a` files and set `ext: "m4a"` in `configure`. The ceramic library (`sounds/ceramic/library/`) ships as `.wav`. If a target needs `.wav` takes (React Native's require map), convert the `.m4a` files (`afconvert -f WAVE -d LEI16 in.m4a out.wav` on macOS, or `ffmpeg -i in.m4a out.wav`).

## Commands

- `/ui-sound`: the full run below.
- `/ui-sound <world>` (`keys`, `bell`, `wood`, `marimba`, `ceramic`): the full run with that world. Skip the choice in step 2. If sound is already wired, only switch the world (step 4 and the config line) and re-check.
- `/ui-sound check`: report only. Do steps 1 and 5 and print the findings. Change no files, except the report in `.sound/`.

## The moments

| moment | when | haptic |
|---|---|---|
| tap | the primary button press | light impact |
| toggle | switch, checkbox, segmented control, select | selection |
| send | message sent, form submitted, posted | medium impact |
| success | payment complete, saved, done (after the server says so) | notification success |
| error | failed, invalid (after the server says so) | notification error |
| notify | incoming notification or toast | light impact x2 |
| open | sheet or modal opens | soft impact |

`wood` and `marimba` have no `open` sound. There, open is haptic only. The kits handle this.

## The run

### 1. Read the app

1. Detect the platform:
   - Web: `package.json` with next, react, vue, svelte, solid, astro, remix, vite, or plain HTML.
   - SwiftUI: `*.xcodeproj` or `Package.swift` and `.swift` files that `import SwiftUI`.
   - React Native: `package.json` with `react-native` or `expo` (`app.json`, `app/_layout.tsx`, `expo-router`).
   - If the repo has more than one app (for example web and mobile), ask which one, or do each in turn.
2. Find the component layer, not the screens: the shared Button, Switch/Toggle/Checkbox, Select/Segmented, Toast or notification system, Dialog/Sheet/Modal, form submit handlers, the payment or checkout success path, and error surfaces (error toasts, form errors, failed requests). Use `references/moments.md` for the search patterns.
3. List the real moments you found, each with `file:line`, in a short table. Mark the ones you will wire. Also note what you will leave silent and why (navigation, hover, typing, scroll).
4. Note whether a mute or sound setting exists already, and where settings live.

### 2. Pick one world

Read `references/worlds.md` and `sounds/manifest.json`. Pick ONE world from what the app is: brand, colours, audience, copy tone. Say why in one line, for example: "keys: a budgeting app with calm, warm copy and muted colours." Tell the user they can say `/ui-sound wood` (or another world) to switch. Do not mix worlds.

### 3. Wire it in at the component level

Put the call in the shared component or the shared handler, once. Do not sprinkle calls across screens.

Web:
- Copy `kit/web/sound.ts` (and `kit/web/react.ts` for React) into the app's lib folder (`lib/sound/`, `src/lib/sound/`, or wherever utilities live).
- Configure once on the client: `sound.configure({ world: "<world>" })`. In Next.js App Router, do it in a small `"use client"` provider mounted in the root layout, or call `useSound({ world })` there. Never at module top level of a server file. The kit is SSR-safe to import.
- Call `sound.play("<moment>")` (or `play` from `useSound()`) in the shared component's handler.

SwiftUI:
- Add `kit/swift/Sound.swift` to the app target. Call `Sound.shared.configure(world: .<world>)` once (in the `App` init or the first view's `.task`).
- Use `.sound(.tap)` on buttons, `.sound(.toggle, trigger: value)` on toggles, `.sound(.open, trigger: isPresented)` on sheets, `SoundButtonStyle()` if the app has one shared button style, and `Sound.shared.play(.success)` in the code path that handles the real result.

React Native / Expo:
- `npx expo install expo-audio expo-haptics`. Copy `kit/react-native/sound.ts` into the app (for example `lib/sound.ts`).
- Regenerate the block between `// ---- generated by /sound: begin` and `// ---- generated by /sound: end`: set `WORLD`, and write one `require(...)` per take for each moment the world has, with paths relative to where the file lives. Leave out moments the world has no file for. Metro needs static `require` calls: no template strings, no loops.
- Call `sound.configure()` once (root `_layout.tsx` or `App.tsx`), then `sound.play("<moment>")` in the shared Pressable/Button, Switch `onValueChange`, toast helper, and result handlers.
- Bare React Native without Expo modules: see the comment at the top of the kit.

Rules. Each one is a requirement, not a suggestion:
- Sound only on the moments that matter. No sound on hover, scroll, typing, focus, page or route navigation, or plain links.
- One sound per user action. A submit button plays `send` (or `tap` on press, then `success`/`error` when the result comes), not `tap` from the Button and `send` from the form at the same instant. Watch nested handlers: a Button inside a clickable card, an icon inside a button, a component that calls `play` and also forwards `onClick` to a parent that calls `play`.
- `success` and `error` follow the real outcome: after the API resolves, after `stripe.confirmPayment` returns, after the server action returns. Never on the click.
- `notify` plays when the toast or notification appears. Put it in the toast helper, not in every caller. If a toast follows a success or error that already played, do not also play notify for that same toast.
- No sound on app load or on mount. The web kit refuses to play before the first user gesture; do not work around it.
- Respect mute. If the app has a settings screen, add a "Sounds" switch wired to `setMuted` / `isMuted`. If there is no settings screen, add the switch where preferences live (account menu, profile) and tell the user where it is. Do not add a new page just for it.
- Respect the OS. iOS native: the kit uses the `.ambient` session, so the silent switch silences it and the user's music keeps playing. Expo: `playsInSilentMode: false` and `mixWithOthers`. Web: never autoplay; the kit unlocks audio on the first gesture.
- Haptics respect reduced motion where the platform exposes it (the kits do this). Haptics stay on when sound is muted, unless the app has its own haptics setting.
- Volume modest by default (0.6). Do not raise it.
- Keep the user's code style. Small diffs. No new dependencies on web.

### 4. Copy only the chosen world's files

Read `sounds/manifest.json` for the file list.
- Web: copy `<skill>/sounds/<world>/*.wav` to `public/sounds/<world>/` (Vite, Next.js, CRA, Astro, SvelteKit's `static/`, or the framework's public folder). If the app is served under a sub-path, set `base` in `configure`. For a smaller download, copy the `.m4a` files instead and set `ext: "m4a"`.
- iOS: copy `<skill>/sounds/<world>/` into the project (for example `<App>/Resources/sounds/<world>/`). If you can edit the `.pbxproj` safely (or the project uses folder-synced groups, Xcode 16+), add it to the app target. Otherwise tell the user the exact step: drag the folder into Xcode, "Create folder references", tick the app target. The kit finds files at `sounds/<world>/`, `<world>/` or the bundle root.
- React Native: copy to `assets/sounds/<world>/` and regenerate the require map (step 3).
- Never copy the other worlds.

### 5. Check

Web:
1. Start the dev server if it is not running (`npm run dev` or the project's script) in the background and wait for the URL.
2. Run `node <skill>/scripts/check.mjs <url>` from the app's folder. It needs Node 22+ and Chrome, Edge, Brave or Chromium (`CHROME_PATH` overrides). It opens the app headless, clicks every visible control (skipping destructive ones and plain links), and writes `.sound/report.md` and `.sound/report.json`.
3. Check the pages where moments live, not only the home page: run it again for each such route (settings, checkout, compose), for example `node <skill>/scripts/check.mjs http://localhost:3000/settings`.
4. Fix every finding and re-run until clean:
   - (a) primary button or toggle with no sound: wire it, or say why it stays silent.
   - (b) double fire: two sounds from one click. Remove the duplicate call.
   - (c) sound or vibration on load: remove it.
   - (d) same take twice in a row: the app is not using the kit's `play`, or creates a new kit per call. Use the singleton.
   - (e) latency over 50 ms on tap, toggle or open: play in the handler, synchronously, before any `await`.
   - (f) files failed to load: wrong path or `base`.
   Exit code 1 means a b, c, e or f finding remains.
5. Optional: `--reduced-motion` confirms haptics stop under reduced motion. `--dry` lists what it would click. `--all` also clicks destructive-looking controls; use it only on a local app with test data. `--fill` fills empty required fields so submit buttons really submit.
6. Add `.sound/` to `.gitignore` if the repo has one.

Native (SwiftUI, React Native):
1. Static check: for every moment in your table, find the call site (`Sound.shared.play`, `.sound(`, `sound.play(`) and confirm it is in the shared component or the result handler, not on a screen. Confirm no call sits in `onAppear`, `.task`, `useEffect` on mount, or a render path. Confirm success/error calls come after the `await`.
2. Build if you can (`xcodebuild -scheme <App> -destination 'generic/platform=iOS Simulator' build`, or `npx tsc --noEmit` for RN). Fix errors.
3. Give the user this device checklist:
   - Tap the main button: one short sound, one light tap in the hand.
   - Flip a switch: a softer click and a selection tick.
   - Send or save: the send sound, then success only when it really succeeded. Turn on airplane mode and try again: the error sound.
   - Open a sheet: the open sound (or only a soft tick on wood/marimba).
   - Flip the silent switch (iPhone): no sound, haptics still there. Play music: it keeps playing.
   - Turn on Reduce Motion: no haptics.
   - Turn the app's Sounds setting off: silence.

### 6. Hand over

Print:
1. One line: the world and why.
2. A table: moment | component (`file:line`) | sound | haptic.
3. The files you changed or added.
4. The check result (paste the summary lines of the last web run, or the native checklist).
5. How to change it: "`/ui-sound <world>` to switch worlds. Mute: the Sounds switch in <where>, or `sound.setMuted(true)` / `Sound.shared.isMuted = true`. Volume: `configure({ volume })`."

## /ui-sound check

Do step 1, then step 5 (web: run the checker on the app's main routes; native: the static check). Print the moments found, the findings, and what you would change. Change nothing.

## Notes on iPhone haptics on the web

iOS Safari has no Vibration API. `navigator.vibrate` does nothing on iPhone. The web kit has one opt-in workaround: `configure({ iosSwitchHaptics: true })` clicks a hidden `<input type="checkbox" switch>` label, which plays the system tick on iOS 18+. It gives one kind of tick, only inside a user gesture, and no patterns. Offer it only if the user asks for haptics on the iPhone web. Say plainly that real iPhone haptics need a native app (SwiftUI or React Native). On Android browsers, `navigator.vibrate` works and the kit uses it.
