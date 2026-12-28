# What the agent knows, and what it costs

An agent works from its context: everything loaded into the conversation so far. Each request sends that context again, so a line that does not help is paid for on every turn and competes with the lines that do. ([How Claude Code uses its context](https://code.claude.com/docs/en/context-window))

## What gets loaded

| Source | When | Keep it |
| --- | --- | --- |
| `CLAUDE.md`, and `AGENTS.md` which it imports | Every session, in full | Under about 200 lines per file |
| Skill names and descriptions | Every session | One or two sentences each |
| A skill's body | When the skill is used; it then stays | Under 200 lines, details in separate files |
| Files the agent reads | When read; they stay | Name the file, so that it does not search |
| Command and tool output | When run; it stays | Short: one test file, the failing part of a log |
| Tool servers (MCP) | Names at the start, details on use | Only the servers you use |
| These guides | When opened | One per task |

Claude Code reads `CLAUDE.md`; most other agents read `AGENTS.md`. In this project `CLAUDE.md` imports `AGENTS.md` with `@AGENTS.md`, so both kinds get the same rules. Keep that import: when a `CLAUDE.md` exists, Claude Code does not load `AGENTS.md` by itself unless you change a setting. ([Memory](https://code.claude.com/docs/en/memory))

An import is a convenience, not a saving. The imported file loads in full.

## Generated files and your files

`AGENTS.md`, `ARCHITECTURE.md`, `CLAUDE.md`, the folder notes and the enforcement config are written from `praxis.architecture.json`.

| You want to | Do this |
| --- | --- |
| Show a new or removed feature module in the agent files | Run `praxiflow sync`. `praxiflow doctor` fails while they are stale |
| Change a layer, a path or a command | Edit `praxis.architecture.json`, run `praxiflow sync`, and add a decision record |
| Add a rule of your own to `AGENTS.md` or `CLAUDE.md` | Edit it. `sync` then leaves that file alone, so from now on you keep its generated parts current yourself |
| Add rules without taking over a generated file | Put them in `.claude/rules/<topic>.md`. Claude Code loads them; other agents do not |
| See what `sync` would do | `praxiflow sync --dry-run` |
| Discard your edits and return to the generated text | `praxiflow sync --force` |

Praxis never rewrites `docs/decisions/`, `DESIGN.md`, these guides or the skills through `sync`; they belong to the project. A project with only a frontend has no architecture record, so `sync` does not apply there.

Use the exact version in `AGENTS.md` (`npx praxiflow@<version> …`), so that everyone's commands produce the same files.

## What to write down

Write it if the agent could not find it in the code, or would spend minutes finding it every session:

- a rule that differs from the framework's usual way, with the reason;
- a trap: code that looks unused but is not, an old pattern not to copy;
- how to run one test, and what it needs to run;
- a correction you have now made twice.

Leave out folder listings, dependency lists, and advice such as "write clean code". An instruction should be specific enough to check: "money is an integer in cents" rather than "handle money carefully".

Then pick the place:

| It matters | Put it in |
| --- | --- |
| In every task | `AGENTS.md` |
| Only for some files | `.claude/rules/<topic>.md` with a `paths` list, which loads when such a file is touched |
| Only for one kind of job, with steps | A skill: [skills.md](skills.md) |
| For the look of the product | `DESIGN.md` |
| As the reason for a choice | `docs/decisions/` |
| Without exception | A test, a lint rule or a hook: [claude-code.md](claude-code.md) |
| Only to you | `CLAUDE.local.md`, kept out of git |

Two instructions that disagree are worse than none. When you add a rule, search for the one it replaces and delete it.

## When to start again

Start a new session when:

- the next task is unrelated to this one;
- the same correction has failed twice;
- the plan is written to a file, and the build can start from that file;
- you want a review. The session that wrote the code already believes in it.

Carry on when the next step depends on what was just learned. When a long session must continue, compact it and say what to keep, for example the failing test, the decisions and the files changed.

Before you stop for the day, have the agent write the state to a file or a pull request description: what is done, what is next, what was tried and failed. A new session reads that in seconds.

## Spending less

In the order that usually matters:

1. **One task per session.** Old history is sent with every new message.
2. **A specific task.** "Validate the input of the login route" reads a few files. "Improve the code" reads the repository.
3. **Quiet commands.** Run one test file while working and the full check at the end. Save long logs to a file and search it.
4. **`praxiflow verify --fast --json` while working.** It leaves out the runtime phase and returns each finding with file, line and fix.
5. **`praxiflow explain <path>` instead of exploring.** It gives the layer, the rules and the generator for a path, even one that does not exist yet.
6. **Generators instead of hand-written structure.** A command replaces many generated lines and their mistakes.
7. **The right model and effort.** Use less for a rename, more for a race condition.
8. **Subagents for noisy work only.** They keep output out of your session, and spend their own tokens doing it.

In Claude Code, `/context` shows what fills the window and `/usage` shows where tokens went. More: [managing costs](https://code.claude.com/docs/en/costs).
