# Guides for working with agents

For a coding agent in this repository and the developer who directs it. Project commands and rules are in `AGENTS.md`; these guides cover the work around them. Open only the one the task needs.

| Guide | Open it when |
| --- | --- |
| [tasks.md](tasks.md) | You are about to hand work to an agent, plan a large change, or review what came back |
| [context.md](context.md) | A session is slow, expensive or forgetful, or you are editing `AGENTS.md` or `CLAUDE.md` |
| [claude-code.md](claude-code.md) | You use Claude Code here and want permissions, hooks, plan mode or CI set up |
| [skills.md](skills.md) | You are writing, changing or debugging a skill in `.claude/skills/` |
| [parallel-work.md](parallel-work.md) | More than one agent, or an agent running without you |
| [security.md](security.md) | A change touches login, data access, uploads, webhooks or secrets, and before every release |
| [payments.md](payments.md) | You are adding or changing checkout, subscriptions, refunds or paid features |

## Skills

Claude Code finds these by itself. Other agents can open the `SKILL.md` files directly.

| Skill | Use it for | Origin |
| --- | --- | --- |
| [web-design](../../.claude/skills/web-design/SKILL.md) | Pages, sections, components and redesigns | Praxis |
| [brand](../../.claude/skills/brand/SKILL.md) | Name, words, logo, colour and type | Praxis |
| [web-motion](../../.claude/skills/web-motion/SKILL.md) | Easing, animation direction, animated charts | Open source, MIT |
| [threejs](../../.claude/skills/threejs/SKILL.md) | 3D scenes with three.js | Open source, MIT |

## Which file wins

1. The user's current request.
2. `AGENTS.md`, and the checks it names. CI enforces them.
3. `DESIGN.md` for anything visible.
4. A skill, then these guides.

If two of them conflict, follow the higher one and say so in your summary, so that someone can fix the lower one.
