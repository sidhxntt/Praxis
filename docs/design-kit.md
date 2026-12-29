# Design and agent kit

Every project with a frontend (a frontend alone, or a frontend beside any server or serverless backend) gets a design and agent-workflow kit as ordinary files in the repository: skills Claude Code loads from `.claude/skills/`, guides for working with coding agents in `docs/agents/`, and a design decisions section in the frontend's `DESIGN.md`. The module is `foundation.design`; a backend alone gets none of it.

The kit is Praxis's own writing, except `threejs` and `web-motion`, two third-party skills under the MIT License, which keep that licence. The rest of what lands in your project is yours to use for anything, including commercial and client work, and you owe Praxis nothing for it.

The kit is guidance that an agent reads. It runs nothing by itself, installs no hook and blocks no command, and it does not guarantee a good design.

## What a project gets

```text
.claude/skills/                at the repository root, where Claude Code loads skills
  web-design/                  how to do UI work here: SKILL.md, references/, scripts/look.mjs
  brand/                       name, words, mark, colour and type: SKILL.md, references/
  threejs/                     three.js and React Three Fiber (MIT, 13 topic folders)
  web-motion/                  easing, motion direction, animated charts and infographics (MIT, 5 guides)
docs/agents/                   README.md index; tasks, context, claude-code, skills,
                               parallel-work, security, payments
DESIGN.md                      frontend root: frontend/DESIGN.md beside a backend
```

- **Skills** sit at the repository root in every shape, also in a full-stack workspace, because Claude Code loads `.claude/skills/` from where it is started. Each is a folder with a `SKILL.md`; long detail is in `references/`, read when a task needs it. `threejs` and `web-motion` are each one skill whose `SKILL.md` routes to the original skills, kept unchanged as subfolders with their `LICENSE`.
- **`web-design`** starts from `DESIGN.md`. When the project was generated with a landing page (`ui.<style>`), that page's look is kept. Its rules come from building Praxis's ten landing pages and from public standards, which it links.
- **`scripts/look.mjs`** opens a page at three widths, saves screenshots and reports faults. It uses the project's own Playwright, installs nothing, and says what to install when Playwright is missing.
- **`DESIGN.md`** gains a `## Design decisions` section before `## Overview`: the product, its look and a dated decision log, with the project's name filled in. The tokens stay in the front matter and the existing sections, written by `styling.tailwind-shadcn` or the selected `ui.<style>`.
- **Agent files** point at the kit. `AGENTS.md` gains a "Design and agent workflow" section and `CLAUDE.md` one line with the same pointers. Both renderers write it: the architecture record's (`foundation.core`, from `praxis.architecture.json`'s `frontend`, so `praxiflow sync` keeps it) and the frontend-only one (when the project has `.claude/skills/web-design/SKILL.md`).

## In a project Praxis did not generate

`praxiflow feature design` ([CLI commands](cli-commands.md#praxiflow-feature), from 2.6.0) copies the four skills to `.claude/skills/` and writes a `DESIGN.md` holding only the design decisions section when there is none. It leaves out `docs/agents/`, which describes how a Praxis project works, and never writes into a skill folder that exists.

## How it is composed

`resolveModuleIds` adds `foundation.design` after the frontend modules (`frontend.*`, `styling.tailwind-shadcn`, `ui.*`) whenever the configuration has a frontend, and records it in `praxis.config.json` like any other module. There is no question for it and no flag: it follows the frontend. Its folder, `cli/templates/foundation.design/`, takes over through the folder-name rule of `config/transition.ts`.

The manifest has two root-scope overlays and one patch:

| Entry | Effect |
| --- | --- |
| overlay `files/skills` → `.claude/skills` | the four skills; the template stores them without the leading dot, so Claude Code does not load them while working on Praxis itself |
| overlay `files/agents` → `docs/agents` | the agent guides |
| patch `DESIGN.md` (frontend scope) | inserts the design decisions before `## Overview`, with `{{projectName}}` filled in |

The composer copies binary files byte for byte: a file is text only when it is valid UTF-8 without a NUL byte in its first 8,000 bytes, and only text has its tokens replaced. Fingerprints hash the bytes, so `doctor` stays exact and `determinism.mjs` covers the kit.

## Changing the kit

- Write it yourself, or add only what a licence allows Praxis to republish, with that licence beside it. A purchase or a membership is not such a licence unless its terms say so.
- Keep it short: an agent pays for every line it loads. State facts that change (prices, model names, flags) by linking to the official page.
- Mark anything that must not be published yet `praxis-placeholder`. `npm run release:check-placeholders` then fails; it runs in `cli`'s `prepublishOnly`, in `publish-cli.yml` and in the [release checklist](../RELEASING.md#placeholder-content-release-blocker).

## Authoritative sources

- Template: [`cli/templates/foundation.design/`](../cli/templates/foundation.design/)
- Selection: [`cli/src/config/resolver.ts`](../cli/src/config/resolver.ts)
- Agent-file pointers: [`cli/src/agentDocs/designKit.ts`](../cli/src/agentDocs/designKit.ts)
- Release guard: [`cli/scripts/release/check-placeholders.mjs`](../cli/scripts/release/check-placeholders.mjs)
- Tests: [`cli/tests/generator/foundationDesign.test.ts`](../cli/tests/generator/foundationDesign.test.ts), [`cli/tests/release/placeholders.test.ts`](../cli/tests/release/placeholders.test.ts)
