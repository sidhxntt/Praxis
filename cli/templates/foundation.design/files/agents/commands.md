<!-- construct-placeholder: temporary content, replace before release -->

# The 14 Commands You'll Actually Use

A quick reference to the Claude Code slash commands and keys you need most, in the order you'll need them: set up, build, check, fix.

Type `/` in Claude Code to run any of them, and to see the rest.

## 1 Set up a project

| Command | What it does |
| --- | --- |
| `/init` | Writes a `CLAUDE.md` so Claude knows your project. |
| `/model` | Pick Fable, Opus, Sonnet or Haiku. |
| `/mcp` | Connect your tools, like GitHub, Figma or a database. |

## 2 Build

| Command | What it does |
| --- | --- |
| `/plan` | Claude shows a plan before it changes anything. |
| `/goal` | Keeps working until the job is done, for example `/goal all tests pass`. |
| `/effort` | How hard it thinks, from low to max. |
| `/compact` | Shrinks a long chat to free up room. |
| `/clear` | Start fresh for a new task. |

## 3 Check before you ship

| Command | What it does |
| --- | --- |
| `/diff` | See everything that changed. |
| `/code-review` | Finds bugs in your changes. Add `--fix` to fix them. `ultra` gives a deep cloud review (it was `/ultrareview`). |
| `/security-review` | Checks your changes for security holes. |

## 4 When something goes wrong

| Command | What it does |
| --- | --- |
| `/rewind` | Undo. Takes code and chat back to a checkpoint. |
| `/doctor` | Checks your setup and offers fixes. |
| `/debug` | Turns on its own log and reads it to see why it misbehaved. |

## Six keys worth knowing

| Key | What it does |
| --- | --- |
| Shift+Tab | Cycle modes, including plan mode |
| Esc | Stop Claude and redirect it |
| Esc Esc | Rewind (on an empty prompt) |
| `@` | Point at a file |
| Ctrl+V | Paste an image (Windows: Alt+V) |
| `claude -c` | Reopen the last chat here |

```sh
claude -c
```

Source: code.claude.com/docs.
