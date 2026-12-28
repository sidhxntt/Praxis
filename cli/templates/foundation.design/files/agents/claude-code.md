# Claude Code in this project

The features that earn their place here, checked against the official documentation in December 2026. Claude Code changes often: if something below does not match what you see, trust the linked page.

One distinction decides most questions. Text in `CLAUDE.md`, a skill or a prompt is advice that the model weighs. A permission rule, a hook or a CI check is applied by a program every time. Use advice for conventions and a program for rules with no exceptions.

## Instructions

`CLAUDE.md` is loaded at the start of every session and imports `AGENTS.md`. Run `/context all` to see which instruction files loaded and `/memory` to open them. What to write in them, and what Praxis regenerates, is in [context.md](context.md). ([Memory](https://code.claude.com/docs/en/memory))

Claude Code also keeps notes of its own about the project on your machine. They are not in the repository and your teammates do not have them. If a note matters to everyone, move it into `AGENTS.md`.

## Plan mode

Use it for changes that cross modules, alter the database or change a contract. Start with `claude --permission-mode plan`, press `Shift+Tab` until the mode shows, or put `/plan` before one prompt. Claude reads, proposes a plan and waits for your approval.

Plan mode is a way of working, not a guarantee that nothing changes: file edits are usually held back, but a shell command run while planning can still write files. ([Permission modes](https://code.claude.com/docs/en/permission-modes))

## Permissions

Interactive sessions may start in a mode where a classifier, not you, approves most actions. That suits everyday work. It is a judgement, so anything that must never happen belongs in a `deny` rule, which holds in every mode.

A starting point for `.claude/settings.json`, shared through git:

```json
{
  "permissions": {
    "deny": ["Read(.env)", "Read(.env.local)", "Read(.env.*.local)", "Edit(.env)"],
    "ask": ["Bash(git push *)"]
  }
}
```

- A bare file name matches in every folder below the project, so `backend/.env` is covered. `.env.example` stays readable.
- Rules are tried in the order deny, ask, allow. A broad deny cannot be narrowed by an allow.
- Add `ask` or `deny` for the commands that reach production in this project: deploys, `terraform apply`, pushing migrations to a live database.
- Add `deny` rules with `Edit(…)` for files that a command writes, such as the typed API client or `convex/_generated/`. Claude should run the command instead.
- Personal rules go in `.claude/settings.local.json`, kept out of git.

Know the limits. A `Read` rule covers Claude's file tools and common commands such as `cat`, but not a script that opens the file. A `Bash` rule matches the text of a command, not its effect. When it matters, turn on the sandbox with `/sandbox`, and keep production credentials off the machine. ([Permissions](https://code.claude.com/docs/en/permissions), [sandboxing](https://code.claude.com/docs/en/sandboxing))

## Hooks

A hook runs your command at a fixed moment. Two are worth having here:

| Moment | Use | How |
| --- | --- | --- |
| `Stop`, when Claude is about to finish | Refuse to finish while the type check fails | Exit with code 2; the error output goes back to Claude |
| `PostToolUse` on `Edit\|Write` | Format the file that was just changed | Run the project's formatter on that path |

The first one, with the type-check command from `AGENTS.md`:

```json
{
  "hooks": {
    "Stop": [
      { "hooks": [{ "type": "command", "command": "<type-check command> 1>&2 || exit 2" }] }
    ]
  }
}
```

Keep a `Stop` hook under a few seconds, because it runs every time Claude finishes a turn. The full `praxiflow verify` is too slow for it; `AGENTS.md` and CI already ask for that.

Hooks run with your user's rights. Read any hook that arrives in a pull request as you would read a shell script. `/hooks` lists the active ones. ([Hooks guide](https://code.claude.com/docs/en/hooks-guide))

## Subagents

A subagent works in its own context and returns only a report. Use one to search widely, to digest long output, or to review code it did not write. A custom one is a Markdown file in `.claude/agents/`:

```markdown
---
name: reviewer
description: Reviews a finished change against its task before a pull request is opened.
tools: Read, Grep, Glob
---
You did not write this code. Compare the changed files with the task you are given.
Report missing requirements, missing tests, and data one user could reach that belongs
to another. Give file and line. Skip style. If nothing is wrong, say so.
```

The `tools` line is enforced, so this reviewer cannot edit. It does not see your conversation: put the task and the list of changed files in the request. ([Subagents](https://code.claude.com/docs/en/sub-agents))

## Reviewing

| Command | What it does |
| --- | --- |
| `/code-review` | Looks for bugs in the changes on the current branch. Reports only, unless you add `--fix` |
| `/security-review` | One security pass over the same changes. Use it with [security.md](security.md) |
| `/verify` | Builds and runs the app and looks at the result, which catches what tests miss |

Any of them can miss a fault or report one that is not there. Judge each finding; do not apply them all by reflex. ([Reviewing locally](https://code.claude.com/docs/en/code-review-local), [commands](https://code.claude.com/docs/en/commands))

## Undo

Press `Esc` to stop the current turn. Press it twice on an empty prompt, or run `/rewind`, to go back to an earlier point in the code, the conversation or both. This restores files that Claude edited with its own tools, not files changed by a shell command. Commit before a risky step. ([Checkpointing](https://code.claude.com/docs/en/checkpointing))

## Without a person: scripts and CI

`claude -p "<task>"` runs once and exits. Give it the smallest set of tools and a limit:

```bash
git diff origin/main...HEAD | claude --bare -p \
  "Review this diff for bugs and missing authorization. One line per finding: file, line, problem." \
  --append-system-prompt-file AGENTS.md \
  --allowedTools "Read" --permission-mode dontAsk --max-turns 15
```

- `--bare` skips hooks, skills, tool servers and `CLAUDE.md`, so a run is the same on every machine; that is why the example passes `AGENTS.md` itself. It needs an API key in the environment.
- Without `--bare`, a `-p` run executes the repository's hooks with no trust question. Never run it that way on a branch you have not read.
- `dontAsk` refuses whatever was not allowed in advance, instead of waiting for an answer nobody will give.
- `--max-budget-usd` caps spending as well.

For GitHub there is an official action. Give its job the least `permissions` it needs, store the key as a repository secret, pin the action to a commit as the generated workflows do, and do not let it run on text from strangers with write access or secrets at hand. The generated CI still decides whether a change is correct; an agent's review is an extra reader. ([Headless runs](https://code.claude.com/docs/en/headless), [GitHub Actions](https://code.claude.com/docs/en/github-actions), [its security notes](https://github.com/anthropics/claude-code-action/blob/main/docs/security.md))

## Praxis inside Claude Code

Claude can run every `praxiflow` command in the shell. The same operations exist as tools through the `praxiflow` server, which `.mcp.json` registers beside `praxis-docs` (the Praxis documentation, read-only); Claude Code asks you to approve them. In a project without that file, run `claude mcp add praxiflow -- npx -y praxiflow@<version> mcp`, with the version from `AGENTS.md`. Use the tools if you want structured results; the commands alone are enough.
