# Agent guides

Short guides for working on this project with Claude Code and other coding agents. `AGENTS.md` at the repository root has the project's own commands and rules; these guides are about how to work with an agent. Read the one the task needs.

| Guide | Read when |
|---|---|
| [briefing.md](briefing.md) | Writing a task for an agent so it gets it right the first time |
| [context.md](context.md) | Keeping the context window useful: CLAUDE.md, pointing at files, clearing |
| [commands.md](commands.md) | The Claude Code commands worth knowing |
| [writing-skills.md](writing-skills.md) | Writing or changing a skill in `.claude/skills/` |
| [swarms.md](swarms.md) | Splitting work across several agents (the `swarm` skill runs it) |
| [autopilot.md](autopilot.md) | Letting an agent run longer tasks on its own, safely |
| [spend-less.md](spend-less.md) | Getting the same work for fewer tokens |
| [security.md](security.md) | Before shipping: secrets, auth, data access, the checks to run |
| [payments.md](payments.md) | Adding payments, checkout and webhooks |

## Skills in this project

Claude Code loads these from `.claude/skills/`:

| Skill | For |
|---|---|
| `web-design` | Any UI work: pages, sections, components, redesigns, landing pages, pricing pages |
| `brand` | The identity: name, positioning, logo, colour and type, before or beside the site |
| `app-design` | Native iPhone and Android app screens |
| `ui-sound` | Interface sound and haptics |
| `web-motion` | Easing, motion direction, animated charts and infographics |
| `threejs` | three.js and React Three Fiber |
| `swarm` | One goal run by a team of agents, verified blind |

Design decisions (tokens, faces, colour jobs, motion, photo direction, the brand card) live in `DESIGN.md` at the frontend root.

The guides above and the `web-design`, `app-design`, `brand`, `swarm` and `ui-sound` skills are temporary content that a later Praxis release replaces. `threejs` and `web-motion` are open-source skills under the MIT License; see the `LICENSE` file in each.
