<!-- construct-placeholder: temporary content, replace before release -->

# Context Is the Whole Game

How to manage what Claude Code holds in its context window, because Claude only knows what's in it and starts to forget when it's overfilled.

## 1 What Claude actually sees

Run `/context` to see yours. In order, the window fills like this:

| # | Block | When it loads | What it holds |
| --- | --- | --- | --- |
| 1 | Setup | Before you type | System prompt, MCP tools, skill list |
| 2 | `CLAUDE.md` | Before you type | And auto memory. Every chat. |
| 3 | You | As you work | All you type, paste and `@` |
| 4 | Files it reads | As you work | Each read stays in the chat |
| 5 | Output | As you work | Builds, tests, logs. Long logs fill fast. |
| 6 | Its replies | As you work | Every answer and plan |

Whatever is left is free room until auto-compact.

## 2 Your CLAUDE.md

Claude reads `CLAUDE.md` in your project root at the start of every chat.

| Put in | Leave out |
| --- | --- |
| Commands it can't guess | What the code already shows |
| Rules that differ from defaults | Long docs (link them) |
| Quirks and gotchas | "Write clean code" |

Example `CLAUDE.md`:

```markdown
# What this is
Waitlist site for Tidy. Next.js + Supabase.

# Commands
npm run dev      localhost:3000
npm run build    run it before saying "done"

# Rules
- Use components/ui. No new UI libraries.
- Colours and fonts only in app/globals.css.

# Gotchas
- Emails only send with RESEND_KEY set.
```

- `/init` writes a starter. `/memory` opens it.
- Same mistake twice? Say "add this to CLAUDE.md".
- Keep it under 200 lines. Longer files get followed less.

(Source: code.claude.com/docs, "How Claude remembers your project".)

## 3 Point at things

| Type | What it does |
| --- | --- |
| `@app/page.tsx` | Puts the whole file in the chat. |
| `@components` | A folder: its file list only. |
| Ctrl+V | Pastes a screenshot (Alt+V on Windows), or drag it in. |
| A docs URL | Paste docs. Don't describe them. |
| `!npm run build` | Runs it. The output joins the chat. |

## 4 Keep it clean

| Type | What it does |
| --- | --- |
| `/clear` | New task, empty context. Use it most. |
| `/compact` | Shrinks the chat, keeps what you name: `/compact focus on the checkout bug` |
| `/rewind` | Pick a message › Summarize from here. |
| `/btw` | Side question. Never enters the chat. |
| `SPEC.md` | Plan into it, `/clear`, build from it. |

## 5 Signs your context is polluted

| Sign | Fix |
| --- | --- |
| It forgets what you said earlier. | `/compact` with a focus, or `/clear`. |
| Each message eats more usage. | Run `/context`. Cut what fills it most. |
| It ignores a `CLAUDE.md` rule. | File too long. Cut what it does right anyway. |
| It drags in an old task. | `/clear` between tasks. |
| It reads and reads, never starts. | Narrow it, or say "use a subagent". |

Sources: code.claude.com/docs (memory, context window, commands).
