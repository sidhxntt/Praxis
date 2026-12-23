<!-- construct-placeholder: temporary content, replace before release -->

# How to Brief Claude

How to write a task brief for Claude Code in five parts, in order, so it stops guessing.

## 1 The anatomy of a brief

One line each is enough.

| # | Part | What it says | Example |
| --- | --- | --- | --- |
| 1 | Goal | The outcome, not the steps. What is true after? | Add a waitlist form. |
| 2 | Context | What it can't see: who it's for, what exists. | Saves to Supabase. |
| 3 | References | Show it: a file to copy, a screenshot, a link. | Match `@Footer.tsx` |
| 4 | Limits | What NOT to touch: files, libraries, scope. | Don't touch the nav. |
| 5 | Done when | A check it can run, and proof it shows you. | Test email lands. |

## 2 Same task, two briefs

Weak:

```text
add a waitlist to my site
```

Claude has to guess where it goes and how it looks, where emails are stored, what it may change, and when it's done.

Strong:

```text
1. Add an email waitlist form to the hero of my landing page.
2. It's for early fans of the app. Save emails to the Supabase table waitlist (it exists).
3. Match the form in @components/Footer.tsx [screenshot]
4. No new libraries. Don't change the nav or pricing.
5. Done when a test email lands in the table, the form says thanks, and it works at 390px wide. Show me.
```

## 3 Seven rules

1. Say the outcome, not the steps. Describe the result you want. Let Claude find the files.
2. Show, don't describe. Ctrl+V a screenshot, `@` a file, paste a link.
3. Fuzzy idea? Let it interview you: `Interview me about [idea], then write SPEC.md.` Build it in a fresh chat.
4. Say what NOT to do. Files to leave alone, no new libraries, don't suppress errors.
5. Define done, so it can check itself. A test, a build, a screenshot to compare. Ask to see the evidence.
6. Plan first on big changes. Shift+Tab to plan mode, or `/plan`. If the change fits in one sentence, skip it.
7. Numbers, not adjectives. "Works at 390px", "3 fields max", "loads in under 1s". Not "simple" or "fast".

## 4 Copy-ready templates

Fill the [brackets].

Build a feature:

```text
Add [feature] to [page or screen].
Context: [who it's for, what already exists].
Follow the pattern in @[similar file].
Don't [add libraries / change X].
Done when [a user can …]. Run it and show me.
```

Change code you don't know:

```text
Read @[folder] and explain how [feature] works.
List the files involved and what could break.
Don't change anything yet. Propose a plan in steps, then wait for my OK.
```

Redesign a screen:

```text
Redesign @[file] to look like this: [screenshot]
Keep the content, data and behaviour as they are.
Change only [layout / type / colours].
Screenshot the result, compare it to my reference, list the differences and fix them.
```

Sources: code.claude.com/docs (best practices, prompt library, commands).
