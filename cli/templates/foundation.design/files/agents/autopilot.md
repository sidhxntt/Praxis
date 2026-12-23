<!-- construct-placeholder: temporary content, replace before release -->

# Claude Code on Autopilot

How to let Claude Code work unattended (four setups with the exact config) while keeping the things you never hand over in your own hands.

You need: Claude Code and a claude.ai plan, a GitHub repo, a test command that works, and `jq` for the hook scripts.

You end with a repo that gets checked every night, a PR waiting most mornings, and nothing merged without you.

A typical day: 18:00 you push and shut the laptop. 02:07 the cloud task wakes up, clones the repo, runs the tests, opens a PR. Monday 08:07 the weekly report lands. 09:00 you read the diff, then merge or close.

## 01 Pick the engine

There are four ways to make Claude run without you typing. The only question that really matters: will your laptop be open?

| Engine | Runs on | Laptop can be shut | Sees your local files | Most often |
| --- | --- | --- | --- | --- |
| `/loop` | Your machine, inside an open session | No: stops when the session exits | Yes | Every 1 min |
| Desktop task | Your machine, Code tab → Scheduled | No: app open, computer awake | Yes | Hourly in the form |
| Cloud task (was "routines") | Anthropic's cloud, via `/schedule` | Yes | No: fresh clone each run | Every 1 hour |
| GitHub Action | A GitHub runner, `schedule:` in the YAML | Yes | No: repo checkout | Your cron |

(From the comparison tables in "Run prompts on a schedule" and "Claude Code GitHub Actions", code.claude.com/docs.)

### The lunch-break babysitter: /loop

```text
/loop 5m check if the deploy finished and tell me what happened
```

```text
/loop check whether CI passed and address any review comments
```

- `/loop` with a fixed interval: `s`, `m`, `h` or `d`.
- No interval: Claude picks 1 minute to 1 hour each time.
- With no prompt it runs the built-in upkeep prompt, or your `.claude/loop.md`.

The mistake: thinking `/loop` would run all night. It only fires while Claude Code is running and idle. Close the terminal and it stops, unless you send the session to the background with `/background`. Recurring loops also delete themselves after 7 days. For real overnight work, use a cloud task.

### The standing brief

Every run, in every engine, starts by reading `CLAUDE.md`. It's the brief you can't give live: how to run the tests, what done means, what never to touch. The docs say keep it under 200 lines. And it's context, not a lock: to really block something, use a hook (section 03).

## 02 Recipe: the nightly fixer

This one runs in the cloud, so the laptop can be shut. It checks the site every night. If something broke, it opens a PR. It never merges.

1. Run `/schedule` inside the repo. It asks for the prompt, the repo and the time. It needs a claude.ai login, not an API key.
2. Pick 02:07, not 02:00. Runs set exactly on the hour can start late. Custom cron is written in UTC.
3. Cut the connectors. All of yours are included by default, and it can write with them. Keep only what the task needs.
4. Run it once and read it: `/schedule run`, then open the run. It's a full session you can scroll through.

The task's prompt, pasted into `/schedule`:

```text
You are the night shift for [my-site.com]. A careful senior engineer, boring on purpose.

What I want to achieve: when I open GitHub in the morning I know if the site broke overnight. If it did, a small PR that fixes it is waiting for me.

How it should feel: like a calm handover note. I read it in two minutes over coffee and I trust it.

The vision: install, build, run the tests. Open [the 5 pages that matter] and check they load without errors. All green? Write one line and stop. Something red? Find the root cause, fix only that, push to a claude/ branch, open a PR.

What I don't want: no refactors, no dependency upgrades, no "while I was here". Never push to main, never touch .env, never merge. If you can't find the cause, open an issue with the evidence instead of guessing.

How: read CLAUDE.md first. Reproduce before you fix. One change, at the root. Keep the failing test with the fix.

The goal: it's done when the run says "all green" with the test output, or there's a PR with what broke, the evidence, the fix, and the test that proves it.

Review: before you open the PR, re-run the tests and the page checks. Read your diff as the person who merges it at 9am. Revert anything you didn't need to change.
```

Four facts about cloud tasks (from "Automate work with scheduled tasks", code.claude.com/docs/en/routines; research preview, plans: Pro, Max, Ultra, Team, Enterprise):

| Fact | Value |
| --- | --- |
| Branch prefix it pushes to, unless the prompt says otherwise | `claude/` |
| Permission mode a cloud run starts in | `auto` |
| Shortest gap between scheduled runs | 1 hour |
| Whose GitHub user its commits and PRs carry | Yours |

## 03 Recipe: done means tests pass

`CLAUDE.md` asks. Hooks make it happen. A hook is a shell command Claude Code runs at a fixed moment, every single time. Claude doesn't get a vote.

Once per tool call:

1. Your prompt.
2. `PreToolUse`: can block it.
3. The tool runs (Edit, Write, Bash).
4. `PostToolUse`: format the file.
5. Next tool, or `Stop`: are the tests green? If red, the hook exits 2, the test output goes back to Claude, and it keeps working. If green, done.

`.claude/settings.json` (3 hooks):

```json
{
  "hooks": {
    "PreToolUse": [{ "matcher": "Edit|Write", "hooks": [{ "type": "command",
      "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/protect.sh"
    }] }],
    "PostToolUse": [{ "matcher": "Edit|Write", "hooks": [{ "type": "command",
      "command": "f=$(jq -r '.tool_input.file_path') && npx prettier --write --ignore-unknown \"$f\""
    }] }],
    "Stop": [{ "hooks": [{ "type": "command",
      "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/tests-green.sh"
    }] }]
  }
}
```

`.claude/hooks/protect.sh` (PreToolUse):

```sh
#!/bin/bash
F=$(jq -r '.tool_input.file_path // empty')
for p in .env package-lock.json .git/; do
  if [[ "$F" == *"$p"* ]]; then
    echo "blocked: $F is protected" >&2; exit 2
  fi
done
```

`.claude/hooks/tests-green.sh` (Stop):

```sh
#!/bin/bash
if ! npm test > /tmp/tests.log 2>&1; then
  tail -n 30 /tmp/tests.log >&2
  echo "tests are red. fix them first." >&2
  exit 2 # = don't stop yet
fi
```

1. Run `chmod +x .claude/hooks/*.sh`, then type `/hooks` in Claude Code. All three should be listed.
2. Swap `npm test` for your test command.

```sh
chmod +x .claude/hooks/*.sh
```

It can't loop forever: after 8 blocks in a row with no tool call in between, Claude Code lets it stop.

The gap: an `Edit|Write` matcher doesn't see files Claude changes through Bash (a `sed`, a script). That's why the test check sits on `Stop`: it looks at the whole repo once per turn, however the files changed.

## 04 Recipe: the Monday report

This one lives in GitHub, so it runs with everything of yours switched off. Every Monday it reads last week's commits and issues and writes you ten lines.

`.github/workflows/monday-report.yml` (runs Mondays 08:07 UTC):

```yaml
name: Monday Report
on:
  schedule:
    - cron: "7 8 * * 1"
jobs:
  report:
    runs-on: ubuntu-latest
    permissions: { contents: read, issues: read, id-token: write }
    steps:
      - uses: anthropics/claude-code-action@v1
        with:
          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          prompt: "In 10 lines: what shipped last week, what's stuck, what i should do first."
          claude_args: |
            --max-turns 10
            --allowedTools "mcp__github__list_commits,mcp__github__list_issues"
```

1. Run `/install-github-app` in the repo, in Claude Code. It installs the app, saves the secret, and opens the workflow PR. It needs `gh` and admin on the repo.
2. Plan or API key: this YAML uses your plan, via `claude setup-token`. With an API key, use `anthropic_api_key` instead.
3. Merge it to main. GitHub only runs schedules from the default branch. Public repo? Schedules switch off after 60 days without activity.
4. Read the run log in the Actions tab. It has no shell and can't push: only the two tools you listed.

### The same thing on your own machine: claude -p

No GitHub. `-p` runs one prompt, prints the answer, exits. Good for cron and scripts.

```sh
claude -p "summarize this week's commits in 10 lines" \
  --allowedTools "Bash(git log *)" > report.md
```

- It only does what you allow. Since v2.1.302, `-p` starts in manual mode: anything not in `--allowedTools` that would ask gets denied.
- In CI, add `--bare`. It skips your local hooks, plugins, MCP servers and `CLAUDE.md`, so every machine gets the same run. It needs `ANTHROPIC_API_KEY`.
- Want numbers? `--output-format json` adds the session id and an estimated `total_cost_usd`.

## 05 More hands, shorter chats

One chat that does everything gets slow and forgetful. So split the work. Three ways, from small to big:

| Way | What it is | How |
| --- | --- | --- |
| A subagent | A fresh helper inside your session. Own context, own tools. It does one job and hands back a summary. | `.claude/agents/*.md` |
| A background session | A whole conversation with no terminal. Keeps going when you close the shell. Stops if the machine shuts down. | `claude --bg "fix the login bug"`, then `claude agents` |
| A worktree | Its own folder and branch, same repo. Two sessions can't step on each other's files. | `claude --worktree fix-nav` |

`.claude/agents/site-checker.md` (a subagent):

```markdown
---
name: site-checker
description: Checks the live site after a deploy.
tools: Read, Grep, Glob, Bash
model: sonnet
---
you check the live site. open each page in [list],
note the status and the first error you see.
don't fix anything. reply in 5 lines max.
```

- Claude reads the description to decide when to send work to it, so write it like a job ad.
- Put the file in `~/.claude/agents/` instead to have it in every project.
- Add `isolation: worktree` to the frontmatter and it works in its own temporary copy of the repo. If it changes nothing, the copy is cleaned up.
- `/agents` just reminds you to ask Claude or edit those folders. On v2.1.197 and older it opened a wizard.

Keep it in the main chat when:

- you're going back and forth, refining;
- planning, building and testing share a lot of context;
- it's a quick, targeted change;
- you want it fast: a fresh agent has to find its bearings.

A fresh agent wins when:

- the work spits out long output you don't need to see;
- you want it on a short leash: fewer tools, a stricter mode;
- it's self-contained and can come back as a summary.

(The two lists follow "Choose between subagents and main conversation", code.claude.com/docs/en/sub-agents.)

At night: `claude --bg --worktree` with a big task before bed. `claude agents` in the morning shows every session and which ones are waiting on you. Space on a row peeks, Enter attaches.

## 06 Before you walk away

Unattended means nobody's there to say no. So the "no" has to be written down before you leave.

Permission modes, from doing less on its own to doing more:

| Mode | What it does |
| --- | --- |
| `plan` | Reads, plans, changes nothing. |
| `default` | "Manual". Asks. |
| `dontAsk` | Denies anything that would ask. Alone, it stalls. |
| `acceptEdits` | Edits files; the shell still asks. |
| `auto` | A classifier checks each action. |
| `bypassPermissions` | No checks at all. Containers and VMs only. |

`.claude/settings.json` (deny wins):

```json
{
  "permissions": {
    "allow": [
      "Bash(npm run *)",
      "Bash(git commit *)"
    ],
    "deny": [
      "Bash(git push *)",
      "Read(./.env)",
      "Read(./secrets/**)"
    ]
  }
}
```

Rules are checked deny → ask → allow. The first match decides.

Fine unattended: tests, builds, lint. Edits on a `claude/` branch. Opening PRs and issues. Reports.

Never unattended: merging, pushing to main. Deploys and migrations. Anything with money: Stripe, ad budgets. Emails to customers. Deleting data. Secrets.

Auto mode blocks some of these by default (force push, production deploys, migrations). Still don't leave them to it.

### The morning check, 5 minutes

- [ ] Open the run and read it. "Succeeded" only means the session didn't crash, not that the work got done.
- [ ] Read the whole diff. Anything you didn't ask for? Ask why, or revert it.
- [ ] Run the tests yourself, once. Claude saying "fixed" isn't proof.
- [ ] Check what it did outside the repo. Connectors and GitHub act as you.
- [ ] Merge by hand, or close it. Closing a PR is a fine outcome.

One tiny experiment, tonight in Claude Code:

```text
/schedule every day at 07:07, run the tests and tell me in one line if anything is red
```

No fixes, no PR. Just read tomorrow's run.

Write the brief. Lock the doors. Read what it did.

Sources (code.claude.com/docs/en/): scheduled-tasks, routines, desktop-scheduled-tasks, hooks-guide, hooks, sub-agents, agent-view, worktrees, headless, github-actions, permission-modes, permissions, memory.
