# Writing and changing skills

A skill is a folder in `.claude/skills/` with a `SKILL.md` file. The agent sees the skill's name and description in every session and loads the rest only when a task calls for it. This makes a skill the right home for a procedure that is needed sometimes. ([Skills in Claude Code](https://code.claude.com/docs/en/skills))

## Does it need to be a skill?

| What you have | Where it goes |
| --- | --- |
| A rule for every task | `AGENTS.md` |
| A rule for certain files | `.claude/rules/` with a `paths` list |
| Steps for one kind of job that you have explained twice | A skill |
| Something that must happen without fail | A hook, a test or a lint rule |
| Structure that `praxiflow add` can generate | The generator. A skill may tell the agent to run it |
| General knowledge about a framework | Nowhere. The model has it, and the official documentation is fresher |

## The file

```markdown
---
name: release-notes
description: Writes the release notes for a version from merged pull requests. Use when the user asks for release notes, a changelog entry or a summary of what shipped.
---

# Release notes

1. Find the last tag: `git describe --tags --abbrev=0`.
2. List what was merged since then. Leave out changes a user cannot notice.
3. Write one line per change: what a user can do now, then the pull request number.
4. Put breaking changes first, each with the step a user must take.

Check: every line names a change a user can see, and every number exists.
```

- The folder name and `name` are the same: lowercase words joined with hyphens. It is also the command, `/release-notes`.
- `description` decides whether the skill is ever used. Say what it does, then when to use it, in the words people type. Put the main use first, because long descriptions are cut.
- The `---` line must be the first line of the file. If the front matter does not parse, the skill loads without its description, so the agent cannot match it to a task.
- Keep `SKILL.md` under 200 lines. The documentation allows more, but the text stays in the conversation after it loads.

## Writing the body

- Start with what to do, not with background.
- Write instructions with a result that can be checked: a number, a command, a file that must exist.
- Give the reason when a rule looks odd. An agent that knows the reason handles the case you did not foresee.
- Say what to do when a step fails or a file is missing.
- One good example teaches more than five rules. Two examples that differ teach the range.
- End with the check that shows the work is finished.
- Avoid capitals and "always" for preferences. If it truly has no exceptions, it belongs in a hook or a test.

Put detail in files beside `SKILL.md` and say when to open each one:

```text
release-notes/
├── SKILL.md
├── reference/tone.md      opened only for public announcements
└── scripts/merged.sh      run, not read
```

A script is better than prose for anything mechanical. The agent runs it and pays only for its output.

## Fields that change behaviour

| Field | Use it when |
| --- | --- |
| `disable-model-invocation: true` | The skill has effects outside the repository (a release, a deploy, a message). Only a person can then start it |
| `allowed-tools` | The skill needs certain commands without a question each time. It adds permission; it does not restrict the skill to those tools |
| `paths` | The skill applies only to some files |
| `context: fork` | The work should run apart from the conversation. Its instructions must then be complete on their own |

These are Claude Code fields. Another agent may ignore them, so never rely on one of them alone for safety.

## The skills that came with this project

They are ordinary files and yours to change.

- Decisions about this product (its colours, type, words) go in `DESIGN.md`, not in the `web-design` or `brand` skill. The skills hold the method; `DESIGN.md` holds the answers.
- To add a method of your own, prefer a new skill over a long edit to an existing one. That keeps later template updates easy to compare with `praxiflow diff`.
- `web-motion` and `threejs` are open source under the MIT licence. Keep their `LICENSE` files.

## Test it

1. Open a new session, so that the agent knows only what the files say.
2. Type three requests that should use the skill, worded as a colleague would, and one that should not. Do not name the skill.
3. Compare one result with and without the skill. If there is no difference, delete the skill.
4. Run `/skills` to see what is installed, and `claude plugin validate .claude/skills` to find front matter that does not parse.

| Symptom | Likely cause |
| --- | --- |
| It is never used | The description lacks the words people use, or the front matter is broken |
| It is used too often | The description is too wide. Say when not to use it, or make it manual |
| Steps are skipped late in a session | The conversation was compacted. Put the important steps at the top, or call the skill again |
| Good on one task, bad on the next | A rule was written for one example. Replace it with the reason behind it |

## Skills from elsewhere

A skill is instructions plus, sometimes, programs that run with your rights. Before you add one, read every file, including scripts; check its licence; and look for commands that download, upload or read credentials. See [security.md](security.md).
