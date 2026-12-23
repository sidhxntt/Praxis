<!-- construct-placeholder: temporary content, replace before release -->

# Spend Less on Claude

How to get the same quality on a smaller bill: where your tokens go, the habits that cut them, and the settings worth changing once; cut the waste, never the quality.

You need: Claude Code on a plan or an API key, one real session to look at, and `jq` for the status line.

You end with a meter you can see, a lighter start for every session, and the same work on fewer tokens.

## 01 Where the tokens go

Claude doesn't remember your chat. Every message sends all of it again: the setup, every file it read, every reply. So a long session isn't one expensive question. It's the same pile, re-read, over and over.

Each turn you pay for the whole bar: what loads before you type, plus the chat so far sent again, plus what you just asked. `/clear` resets it for the next task. Caching makes the re-sent part much cheaper (section 05), but not free.

| Number | What it means |
| --- | --- |
| 1M | Tokens of context on Opus and Sonnet 5.5, by default |
| ~967K | Where it compacts on its own. A compaction is itself a big request. |
| 5 hours, and a week | The two windows a Pro or Max plan counts usage in |
| 5x | Max's usage compared to Pro, on the same windows |

claude.com/pricing: "how fast you reach a limit depends on the model you use, how long your chats are, and how large your files are."

### What's loaded before you type a word

1. System prompt and tools.
2. `CLAUDE.md`: the one you control most.
3. Auto memory: the first 200 lines / 25KB of `MEMORY.md`.
4. MCP tool names: names only; definitions load when a tool is used.
5. Skills: descriptions only.
6. The rest is room for the work.

Run `/context` to see your own. The docs: "CLAUDE.md, auto memory, MCP tool names, and skill descriptions all load into context."

### What fills a session fastest

- Whole files. Every file it opens stays in the chat. A 2,000-line file read "to look" rides along on every turn after.
- Command output. A full test run, a build log, a long `git diff`. All of it, every turn.
- Screenshots. Images count as tokens too. One is fine. Ten in a design loop add up.
- Tool results. An MCP server that returns a whole page or table when you needed one row.

The expensive habit: one session for the whole day. The login bug at 10, the pricing page at 2, an email at 5. By the afternoon every small question re-sends a morning of logs about a bug that's already fixed. One task, one session.

## 02 See it before you cut it

You can't save what you can't see. Three things to look at, and one to keep on screen.

| Type | What it shows | Good to know |
| --- | --- | --- |
| `/usage` | Session cost, your plan's usage limits, activity stats | `/cost` and `/stats` are the same command. On a plan, the dollar figure isn't what you're billed: watch the limits. |
| `/context` | A coloured grid of what fills the context, by category, with suggestions | It lists which `CLAUDE.md` and memory files loaded. Run it at the start of a session, once. |
| `claude -p … --output-format json` | A scripted run, with an estimated `total_cost_usd` | How the run costs in the swarms guide were measured. |
| `/statusline` | Sets up a line under the prompt, always on | The meter, below. |

### The meter: cost, context, and your 5-hour window

`~/.claude/settings.json`, add this:

```json
{
  "statusLine": {
    "type": "command",
    "command": "~/.claude/meter.sh"
  }
}
```

`~/.claude/meter.sh` (then `chmod +x ~/.claude/meter.sh`):

```sh
#!/bin/bash
jq -r '
  "$\(.cost.total_cost_usd // 0 | . * 100 | round / 100)"
  + " · ctx \(.context_window.used_percentage // 0)%"
  + (if .rate_limits then " · 5h \(.rate_limits.five_hour.used_percentage)%" else "" end)'
```

It shows `$1.23 · ctx 42% · 5h 17%`. It reads the JSON Claude Code pipes in on every update. The 5-hour and 7-day fields only exist for Pro, Max and Ultra, after the first reply. The dollar figure is an estimate at list price.

Read it like a fuel gauge:

- Context past half on a task that's nearly done? Finish it, then `/clear`.
- Context past half and you're just starting? You're carrying something you don't need: `/context` shows what.

## 03 The habits

Most of the saving is free. It's how you use the chat, not which plan you're on.

| Do this | Why it saves |
| --- | --- |
| `/clear` between tasks | A new task gets an empty context. The docs say it plainly: "/clear costs nothing." |
| `/compact` with a focus | `/compact focus on the auth fix` keeps what matters and drops the rest. Use it mid-task, not instead of `/clear`: a compaction is itself a big request. |
| Point at the file | `@app/pricing/page.tsx` beats "find the pricing page": no search through the repo, no files read just to look. |
| Send noise to a subagent | Long test output, a big search, a log dig. It happens in the helper's context and only a summary comes back to yours. |
| Don't paste the whole log | The 20 lines around the error, not 4,000 lines of build output that stay in context for every turn after. |
| Say what done means | A vague ask gets three rounds of "not quite". A clear one gets one. The cheapest token is the round you don't need. |

(`/clear`, `/compact` and subagents from "Manage costs effectively", code.claude.com/docs/en/costs, and sub-agents.)

One long session versus one task per session:

- One long session: "fix the login bug", then "also, the pricing page", then "while you're here, write the launch email". Every reply re-reads the bug's logs.
- One task, one session: fix the login bug → `/clear` → the pricing page → `/clear` → the launch email. Each starts light. Each ends when it's done.

A cheap first message, one round instead of three:

```text
What I want to achieve: [the pricing page shows yearly prices when the toggle is on].
The files: [@app/pricing/page.tsx @lib/plans.ts]. Don't read anything else unless you have to, and tell me first.
Done when: [npm test passes and the yearly toggle shows 20% off].
Don't: refactor, rename, or touch styles. One small change, then show me the diff.
```

The subagent that cost more: a subagent isn't free. Every one sends its own requests, and they count against the same usage as your chat. It saves when it keeps noise out of a long session. For a quick, small change, doing it in place is cheaper and faster.

## 04 The right model and effort

Pick the model for the job, not the cheapest one. Sonnet 5.5 costs half of Opus and handles most coding. Below that, quality drops, and a redo costs more than it saved.

API price per million tokens (input / output), from platform.claude.com/docs/en/about-claude/pricing:

| Model | Input | Output |
| --- | --- | --- |
| Opus 5.5 | $4 | $20 |
| Sonnet 5.5 | $2 | $10 |

On a plan you don't pay per token, but a bigger model uses your limits faster. Don't use Haiku for real work: quality first.

| Type | Use it for |
| --- | --- |
| `/model sonnet` | Most coding. The docs: "Sonnet handles most coding tasks well and costs less than Opus. Reserve Opus for complex architectural decisions." |
| `/model opusplan` | Opus while you plan, Sonnet while it builds. Careful: each switch into plan mode starts a fresh cache. |
| `/effort high` | The floor for real work. The 5.5 models default to medium, so set it. Lower is "faster and cheaper", and worse on anything that matters. Max is "prone to overthinking": test it before you make it a habit. |
| `model: sonnet` | In a helper subagent's frontmatter: reading logs, searching, summarising. Sonnet 5.5, never smaller: a helper that misreads costs more than it saves. |

`.claude/agents/log-reader.md` (a helper):

```markdown
---
name: log-reader
description: Reads long logs and test output, returns the cause in 5 lines.
tools: Read, Grep, Bash
model: sonnet
---
read the log or output you're given. find the first real error, the file and line,
and the likely cause. reply in 5 lines max. don't fix anything.
```

To put every subagent on one model, set `CLAUDE_CODE_SUBAGENT_MODEL` (with `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1` to override their frontmatter, v2.1.257+).

How to pick: Sonnet 5.5 on high reads, searches, builds and fixes, most of the day. Opus gets the plan, the architecture, and the bug nobody can find. Never drop to Haiku: a wrong answer done twice costs more than the tokens it saved.

## 05 Trim what's always loaded

Whatever loads at the start, you pay for in every session, on every turn. Fifteen minutes here pays back every day.

1. `CLAUDE.md` under 200 lines. The docs' own target: "longer files consume more context and reduce adherence." Imports don't help: they load too.
2. Workflows into skills. "How we release", "how we write emails": move them out of `CLAUDE.md` into skills. A skill's body loads only when it's used.
3. Switch off idle MCP servers. Toggle them off in `/mcp`. The config stays, the connection goes. Tool definitions already load only when used.
4. Hide manual-only skills. `disable-model-invocation: true` takes a skill out of context entirely. You still run it with its slash command.

(Memory, skills, MCP and costs pages, code.claude.com/docs.)

### The cache: why the re-sent part is cheaper, and what breaks it

Claude Code caches the start of your conversation for you. A cached read costs a small fraction of a fresh one. The cache lasts about an hour on a plan, five minutes on an API key. The lifetime is set with `promptCacheTtl` or `CLAUDE_CODE_PROMPT_CACHE_TTL` (`5m` or `1h`). (Source: "Prompt caching", code.claude.com/docs/en/prompt-caching.)

Resets the cache (you pay full price again):

- switching model mid-session;
- `/compact`;
- connecting or removing an MCP server, when tool search is off;
- a long break past the cache's lifetime.

Keeps it:

- editing `CLAUDE.md` mid-session (the change loads after `/clear` or `/compact`);
- staying on one model for the task;
- coming back within the hour, on a plan.

The switch that cost the most: flipping between Opus and Sonnet every few messages "to save money". Each switch throws away the cache, so the whole conversation gets read again at full price on the new model. Pick the model for the task, then stay on it.

## 06 If you build on the API

Your app pays per token, with no plan in between. Four levers, from the pricing page:

| Lever | Number | Detail |
| --- | --- | --- |
| Prompt caching | 0.05x | A cached read on Opus and Sonnet 5.5 (0.1x on most models). Writes cost 1.25x, or 2x for an hour. |
| Batch API | 50% off | Input and output. Most batches finish within an hour, all within 24. |
| Minimum cacheable prompt | 512 tokens | The shortest prompt the 5.5 models will cache. Shorter ones silently don't. |
| Tool search | -85% | A big tool set can cost ~55K tokens before any work; search typically cuts it by over 85%. |

Also: the effort parameter works on the API too, and fast mode costs 2x for up to 2.5x speed. (Pricing, prompt-caching, batch-processing and tool-search-tool pages, platform.claude.com/docs.)

### The 5-minute audit

- [ ] Run `/context` in a fresh session. What's the biggest block before you've typed anything?
- [ ] Count your `CLAUDE.md` lines. Over 200? Move a workflow into a skill.
- [ ] Open `/mcp`. Switch off every server you didn't use this week.
- [ ] Set your default to Sonnet 5.5 on high effort, and keep Opus for the hard calls.
- [ ] Add the meter (two files, section 02). You'll start clearing on your own.

For scale: the docs give one real benchmark: across enterprise deployments, about $13 per developer per active day, and under $30 a day for 90% of users. If you're far above that on an API key, something on this list is the reason.

One tiny experiment: tomorrow, before your first prompt, run `/context`. Do the audit. Run it again in a fresh session and see how much lighter your start got.

See it. Clear it. Cut waste, never quality.

Sources: code.claude.com/docs/en/ (costs, commands, context-window, model-config, sub-agents, memory, mcp, skills, prompt-caching, statusline); platform.claude.com/docs (pricing, prompt-caching, batch-processing, tool-search-tool); claude.com/pricing.
