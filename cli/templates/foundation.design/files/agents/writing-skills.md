<!-- construct-placeholder: temporary content, replace before release -->

# Skills in 10 Minutes

How Claude Code skills work and how to write your own: a skill is one file of instructions that Claude reads only when the job calls for it.

## The folder, the file, how it loads

```text
~/.claude/skills/
└─ ship-notes/
   ├─ SKILL.md
   └─ examples.md
```

1. The folder name is the command.
2. `SKILL.md` has frontmatter (`name: ship-notes`, `description: Use when …`) and then the instructions, for example:
   1. Read git log since the tag.
   2. Group: new, fixed, changed.
   3. One plain line each.
3. Extra files (like `examples.md`) are read only if needed.

How it loads:

- Every session, Claude sees only the name and description.
- You ask for it, or type `/ship-notes`: the whole `SKILL.md` enters the chat.
- It stays for the rest of the chat.
- After compaction, only its first 5,000 tokens stay.

## 1 Where skills live

| Location | Scope |
| --- | --- |
| `~/.claude/skills/` | Personal: every project on this computer. Wins a name clash. |
| `.claude/skills/` | Project: this repo only. Commit it; your team gets it. |
| A `.zip` skill | Unzip it into your skills folder, as below. |

```sh
unzip my-skill.zip -d ~/.claude/skills/
```

## 2 Run one

| How | What happens |
| --- | --- |
| Just ask: "Write the release notes." | Claude matches your words to each description. |
| `/ship-notes` | Runs it now. Words after it arrive as `$ARGUMENTS`: `/ship-notes v2.4` |
| `/skills` | Lists what's installed. New skills folder mid-session? `/reload-skills` |

A skill can run commands on your computer. Read a `SKILL.md` before you install it.

## 3 Write your own

Save as `~/.claude/skills/ship-notes/SKILL.md`:

```markdown
---
name: ship-notes
description: Release notes from git history. Use when I say "release notes" or "what shipped".
# disable-model-invocation: true   <- uncomment for manual only
---
Write release notes for $ARGUMENTS.
1. Read git log since the last tag.
2. Group into New, Fixed, Changed. Skip chores.
3. One plain-English line each, newest first.
```

Rules:

- The description is the trigger. Use case first, in your words.
- Key rules at the top. Compaction keeps only the file's start.
- Under 500 lines. Put reference in a second file; say when to read it.

Troubleshooting:

- Won't trigger? Add the words you type to the description.
- Too eager? Narrow it, or uncomment the manual-only line.

Sources: code.claude.com/docs (skills).
