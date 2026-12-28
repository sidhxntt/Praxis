# Design and agent kit

Every project with a frontend (a frontend alone, or a frontend beside any server or serverless backend) gets a design and agent-workflow kit as ordinary files in the repository: skills Claude Code loads from `.claude/skills/`, guides for working with coding agents in `docs/agents/`, and a brand card in the frontend's `DESIGN.md`. The module is `foundation.design`; a backend alone gets none of it.

> **Temporary content.** Most of the kit is copied, close to verbatim, from the paid Construct toolkit as a placeholder the owner chose to ship during 2.0 development. It is replaced with Praxis's own before release, and a release guard refuses to publish while it is there ([Placeholder content](#placeholder-content-and-the-release-guard)). The `threejs` and `web-motion` skills are open source (MIT) and stay.

## What a project gets

```text
.claude/skills/                at the repository root, where Claude Code loads skills
  web-design/                  UI work: process, references, rendered kits, scripts, stand-in fonts
  app-design/                  native iPhone and Android app screens
  brand/                       brand identity: positioning, logo, colour, type (vendored paper.js and opentype.js, MIT)
  swarm/                       one goal run by a team of agents, verified blind
  ui-sound/                    interface sound and haptics (CC0 sounds)
  threejs/                     three.js and React Three Fiber (MIT, 13 topic folders)
  web-motion/                  easing, motion direction, animated charts and infographics (MIT, 5 guides)
docs/agents/                   README.md index; briefing, context, commands, writing skills,
                               swarms, autopilot, spend less, security, payments
DESIGN.md                      frontend root: frontend/DESIGN.md beside a backend
```

- **Skills** sit at the repository root in every shape, also in a full-stack workspace, because Claude Code loads `.claude/skills/` from where it is started. Each is a folder with a `SKILL.md`. `threejs` and `web-motion` are each one skill whose `SKILL.md` routes to the original skills, kept unchanged as subfolders with their `LICENSE`.
- **`web-design`** carries a short "In this Praxis project" section: `DESIGN.md` comes first, and when the configuration selects a `ui.<style>` template that design is the starting kit; its "three directions" exploration runs only when a redesign is asked for. Its references add the converted guides `landing-page.md`, `references.md`, `pricing.md`, `ship.md`, `design-library.md`, `prompt-book.md`, `skill-stack.md` and `web-designer-basics.md`, and `motion.md` ends with five rules for motion on the web.
- **Scripts stay in the skill.** `web-design` and `app-design` render pages with `playwright-core`, which their `doctor.mjs --fix` installs into the skill's own folder (`package.json` there pins it exactly). It never becomes a dependency of the generated project.
- **`ui-sound`** ships the `.m4a` takes of its five sound worlds and the ceramic library (2.3 MB); the `.wav` takes of the seven moments (5.3 MB) are left out to keep the package small. Its `SKILL.md` says how to convert when a `.wav` is needed.
- **`DESIGN.md`** gains a `## Brand card` section before `## Overview`, filled with the project name and placeholders: name, one line, audience, the one action, three feel words, one hex, photos and proof; then type faces and scale, colour tokens each with one job, radii, shadows, motion cadence, photo direction and five things this project never does. The tokens stay in the front matter and the existing sections, written by `styling.tailwind-shadcn` or the selected `ui.<style>`.
- **Agent files** point at the kit. `AGENTS.md` gains a "Design and agent workflow" section (UI work uses `web-design`, brand work `brand`, multi-agent work `swarm`, the guides index `docs/agents/README.md`, design decisions in `DESIGN.md`), and `CLAUDE.md` one line with the same pointers. Both renderers write it: the architecture record's (`foundation.core`, from `praxis.architecture.json`'s `frontend`, so `praxiflow sync` keeps it) and the frontend-only one (when the project has `.claude/skills/web-design/SKILL.md`).

## How it is composed

`resolveModuleIds` adds `foundation.design` after the frontend modules (`frontend.*`, `styling.tailwind-shadcn`, `ui.*`) whenever the configuration has a frontend, and records it in `praxis.config.json` like any other module. There is no question for it and no flag: it follows the frontend. Its folder, `cli/templates/foundation.design/`, takes over through the folder-name rule of `config/transition.ts`.

The manifest has two root-scope overlays and one patch:

| Entry | Effect |
| --- | --- |
| overlay `files/skills` → `.claude/skills` | the seven skills; the template stores them without the leading dot, so Claude Code does not load them while working on Praxis itself |
| overlay `files/agents` → `docs/agents` | the agent guides |
| patch `DESIGN.md` (frontend scope) | inserts the brand card before `## Overview`, with `{{projectName}}` filled in |

The composer copies binary files (fonts, images, audio) byte for byte: a file is text only when it is valid UTF-8 without a NUL byte in its first 8,000 bytes, and only text has its tokens replaced. Fingerprints hash the bytes, so `doctor` stays exact and `determinism.mjs` covers the kit. The template is stored once; npm packs it once.

## Placeholder content and the release guard

Every text file copied or derived from Construct (the `web-design`, `app-design`, `brand`, `swarm` and `ui-sound` skills, and every guide converted from its PDFs) carries a marker as its first line, or right after a `SKILL.md`'s front matter or a script's `#!` line:

| File type | Marker |
| --- | --- |
| Markdown, HTML | `<!-- construct-placeholder: temporary content, replace before release -->` |
| JavaScript, TypeScript, Swift | `// construct-placeholder: ...` |
| CSS | `/* construct-placeholder: ... */` |

Files that cannot carry a marker (fonts, images, audio, JSON) are listed in `cli/templates/foundation.design/construct-placeholder.json`, which is not copied into projects. Third-party files inside those folders (the vendored paper.js and opentype.js, their licences, the Selawik font licence) are listed separately and not marked.

`npm run release:check-placeholders` fails while any marker or that manifest exists under `cli/templates`. It runs in `cli`'s `prepublishOnly`, in `publish-cli.yml` and in the [release checklist](../RELEASING.md#placeholder-content-release-blocker); it is not part of `npm test`, which passes while the placeholder is in place. Personal data, emails and links to the seller's pages were removed from the copied content; the kit's demo pages use example names and `example.com` addresses.

## Authoritative sources

- Template: [`cli/templates/foundation.design/`](../cli/templates/foundation.design/)
- Selection: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Agent-file pointers: [`cli/src/agentDocs/designKit.ts`](../cli/src/agentDocs/designKit.ts)
- Release guard: [`cli/scripts/release/check-placeholders.mjs`](../cli/scripts/release/check-placeholders.mjs)
- Tests: [`cli/tests/generator/foundationDesign.test.ts`](../cli/tests/generator/foundationDesign.test.ts), [`cli/tests/release/placeholders.test.ts`](../cli/tests/release/placeholders.test.ts)
