# Several agents, and agents on their own

Start with one agent. A second one costs its own tokens, knows nothing the first one learned, and gives you a second result to read. It pays when the work is truly separate.

## When it helps

| Work | Why |
| --- | --- |
| Reviewing a finished change | The reviewer has no stake in the approach |
| Independent features in different modules | No shared files, no waiting |
| Searching or reading a lot for a short answer | The noise stays out of the main session |
| Several theories about one bug | Each gets a fair test |
| One mechanical change across many files | It splits into equal parts with the same check |

## When it hurts

- Steps that depend on each other. The second agent waits or guesses.
- Two agents editing the same file. One overwrites the other, or you merge by hand.
- A design that is not settled. Each agent settles it differently.
- Small tasks. The briefing takes longer than the work.
- More results than you can review. Unread work is not finished work.

If you cannot say in a sentence what each agent owns, use one.

## Divide by files

1. Do the shared part first, alone, and merge it: the database change, the API contract, the shared types, a new design token.
2. Give each agent a list of folders it may write to. The lists must not overlap. In a generated backend a feature module is a natural unit; in the frontend, a page with its own components.
3. Name the files nobody in the group may touch.

These collide even when the features are unrelated. Give each to one agent, or change it before the split:

- lockfiles and `package.json`;
- database migrations, whose order matters;
- `openapi/openapi.yaml`, and the typed client generated from it;
- files with `@praxis:` anchors, such as the router. Every `praxiflow add` inserts there;
- `praxis.architecture.json` and the agent files, which `praxiflow sync` rewrites;
- `DESIGN.md` and the global stylesheet.

A practical order: run all the `praxiflow add` commands in one session, commit, then let one agent fill in each module.

## Give each agent its own checkout

A git worktree is a second working folder on its own branch that shares the repository's history. ([git worktree](https://git-scm.com/docs/git-worktree))

```bash
git worktree add ../shop-invoices -b feat/invoices
git worktree list
git worktree remove ../shop-invoices    # when the branch is merged or abandoned
```

Git refuses to check out one branch in two worktrees, which is what you want. In Claude Code, `claude --worktree invoices` creates one and starts a session in it. ([Worktrees in Claude Code](https://code.claude.com/docs/en/worktrees))

A worktree separates files and nothing else:

- **Dependencies** are not installed. Run the lockfile install first.
- **`.env` files** are not there, because git ignores them. Copy development values only. Claude Code copies the files listed in `.worktreeinclude`.
- **Ports, databases and containers** are shared. Give each worktree its own ports, its own database name and its own `COMPOSE_PROJECT_NAME`. Otherwise one agent's migration breaks another's tests.

## Brief each one completely

A new agent has the instruction files and your message. It has not seen your conversation. Each brief needs:

- the four parts of a task ([tasks.md](tasks.md));
- the folders it may write to and the files it must not;
- the decisions already made, so that it does not reopen them;
- what to hand back: the branch, the output of the checks, and what it could not do.

## Put it back together

Merge one branch at a time. After each merge, run the full verify command from `AGENTS.md` on the result, because two branches that pass alone can fail together. If a lockfile or generated file conflicts, take one side and run the command that writes it. Never merge its lines by hand.

## Independent review

A useful reviewer did not write the code and is not told that it is good.

- Give it the task and the diff. Leave out the author's explanation and your own opinion.
- Ask for specific faults: missing requirements, missing tests, data that the wrong user can reach, behaviour when a request is repeated.
- Ask for file, line and a way to reproduce. Drop findings that have none.
- Say that "nothing found" is an acceptable answer. A reviewer told to find problems will find some.
- For risky changes use two reviewers with different questions, for example security and data loss, rather than two with the same one.

Agents agreeing with each other is not evidence. A failing test is.

## Running without you

Before you walk away, answer these five:

1. **Done.** Is there a command or a written spec that says when it is finished?
2. **Check.** Can the agent run that itself?
3. **Reach.** What can it touch? Give it a worktree or container, one branch, no production credentials, and no right to deploy or merge.
4. **Limit.** What stops it? Set a maximum number of turns or a spending cap, and a time limit on the job.
5. **Result.** Where does it go, and who approves it? A pull request that a person merges is the usual answer.

Add to the brief: "If the same step fails three times, or you need a decision that is not in this task, stop and write down what you found." Without it, an agent tends to work around the obstacle, sometimes by weakening the check.

Run it for ten minutes while you watch before you run it for a night. Protect the main branch on the server, so that a mistake cannot reach it. Commands and flags are in [claude-code.md](claude-code.md).

## Choosing a form in Claude Code

| Form | Fits |
| --- | --- |
| Subagent | A side job whose result is a short report |
| Separate sessions in worktrees | Features that you steer yourself |
| `/batch` | One large mechanical change; it shows the split for approval first |
| Agent teams | Workers that must talk to each other. Experimental, and the most expensive |

[The official comparison](https://code.claude.com/docs/en/agents) says which are stable today.
