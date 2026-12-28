# Giving an agent a task

An agent reads the code well. It cannot read what was said in a meeting, which of two designs you prefer, or what you will check at the end. A good task supplies exactly that.

## Four parts

1. **Goal.** What a user or caller can do afterwards that they cannot do now. One or two sentences.
2. **Where.** The files, module, route or page to start from, and one existing example to follow. If you do not know, say so and ask the agent to find out first.
3. **Constraints.** What must not change, what is out of scope, and any choice you have already made.
4. **Check.** Commands that pass or fail, plus the cases that must be covered. If the result is visual, name the page and the widths to look at.

Leave out what the agent can find: the folder layout, the framework, the lint rules. Those are in `AGENTS.md` or in the code.

If a task has no check, writing one is the first step. For a bug, that is a test that fails for the reported reason.

## Example

A generated project has an Express backend with an `orders` module and a Next.js frontend.

Too thin:

> Let people cancel orders.

The agent has to guess who may cancel, until when, and what cancelling does. It will guess, and the code will look finished.

Better:

> **Goal:** a signed-in customer can cancel their own order while its status is `pending`.
>
> **Where:** the `orders` module in the backend. Start with `praxiflow add endpoint orders POST /orders/{id}/cancel`, then fill in the service. Add a Cancel button to the order page in the frontend, using the typed client.
>
> **Constraints:** no new dependency. Do not change the order list. Refunds are a separate task: cancelling does not touch the payment.
>
> **Check:** tests for: own pending order (cancelled), own shipped order (409), someone else's order (404), no login (401), cancelling twice (the second call changes nothing). Then run the verify command from `AGENTS.md`. Show me its output and the order page at 390 and 1280 px.

The cases do most of the work. Each one settles a decision the agent would otherwise make alone, and each becomes a test.

On Convex or Supabase the shape is the same; the generator differs. `AGENTS.md` lists the ones this project has.

## Small, large, unclear

| The change | Do this |
| --- | --- |
| You could describe the diff in a sentence | Ask for it directly. A plan costs more than it saves |
| It crosses modules, changes the database or an API contract, or is hard to undo | Plan first |
| You are not sure what you want | Ask the agent to interview you, write the answers to a spec file, and start a new session from that file |

A task that needs the word "and" several times is usually several tasks. Split it so that each part can be checked and merged alone.

## Plan before a large change

Ask for a plan and no edits. A usable plan names:

- the files that will change, and the generator commands to run;
- the order of steps, each ending in a state that passes the checks;
- the database migration, and how to go back;
- what could break for existing users or callers;
- open questions, listed rather than silently answered.

Read the plan for what is missing: permissions, empty and error states, old data, a second request arriving at the same time. Correcting a line of a plan is cheap. Correcting ten files built on it is not.

If the change alters the architecture (a new layer, a different data path), it also needs a decision record in `docs/decisions/`.

## While it runs

- Watch the first steps. If the agent opens the wrong files, stop it and add the missing fact.
- After two failed corrections of the same point, start a new session with a better task. The old one now contains two wrong attempts that the agent keeps reading.
- If the agent wants to weaken a test, a type or a lint rule to get a pass, stop and find out why it fails.

## Review the result

"Done" is a claim. Ask for evidence: the command and its output, or the screenshot.

1. Read the diff, tests first. Do they check the behaviour you asked for, or only that the code runs?
2. Look for changes you did not ask for. Take them out or move them to their own change.
3. Try one case the task did not mention: an empty list, a very long name, a slow network, a second click.
4. For data access, call it as a different user. See [security.md](security.md).
5. For anything important, use a reviewer that did not write it. See [parallel-work.md](parallel-work.md).

When you correct the same thing a second time, write it down where the next session will see it. [context.md](context.md) says where.
