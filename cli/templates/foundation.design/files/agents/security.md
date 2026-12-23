<!-- construct-placeholder: temporary content, replace before release -->

# Security Before You Ship

Ten checks for the mistakes that actually bite when you build fast with Claude Code; none of them are hard, you just have to know they're there.

## The line between browser and server

Every request crosses one line. What is on the browser side, anyone can read and anyone can change. What is on the server side, only you can read, so every decision lives there.

| The browser (`yourapp.com`) | The server |
| --- | --- |
| `price: 4900` | `STRIPE_SECRET_KEY` |
| `role: "user"` (or `"admin"`) | `sb_secret_<redacted>` |
| `userId: 812` | Who is asking? |
| `NEXT_PUBLIC_…` values | Is this theirs? |
| | What does it cost? |

The ten checks:

1. Keys stay secret: what the browser sees, and the leak plan.
2. The database isn't open: row level security on every table.
3. Every request says who it is.
4. The client can lie: who's asking, what it costs, whose it is.
5. Webhooks prove they're Stripe.
6. Limits on anything that costs money.
7. Uploads go where you decide.
8. Packages you didn't write.
9. Errors say nothing to strangers.
10. Claude Code runs safely too.

You end with a repo that passed ten checks with proof, and a list you tick before every launch.

## 01 Keys stay secret

Start with the one that costs real money. A key in the wrong place is a key anyone can use, on your bill. It only goes wrong in two places: git and the browser.

Next.js copies every `NEXT_PUBLIC_` value into the JavaScript it sends to the browser, at build time (`next build`). Everything else stays in Node. (Source: nextjs.org/docs, environment variables.)

| In `.env.local` | Where it ends up |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL="https://yourapp.com"` | Inlined into the JavaScript sent to every visitor, readable |
| `NEXT_PUBLIC_SUPABASE_URL="https://xyz.supabase.co"` | Inlined into the JavaScript sent to every visitor, readable |
| `STRIPE_SECRET_KEY` | Server only, read as `process.env.STRIPE_SECRET_KEY` |
| `ANTHROPIC_API_KEY` | Server only, read as `process.env.ANTHROPIC_API_KEY` |

The trap: rename it `NEXT_PUBLIC_STRIPE_SECRET_KEY` and it moves into the browser bundle.

Before (`components/Chat.tsx`), the key ships to every visitor:

```tsx
'use client'
const res = await fetch('https://api.anthropic.com/v1/messages', {
  headers: { 'x-api-key': process.env.NEXT_PUBLIC_ANTHROPIC_KEY },
  // …
})
```

After (`app/api/chat/route.ts`), the call happens on the server:

```ts
export async function POST(req: Request) {
  const user = await getUser() // see check 03
  if (!user) return new Response(null, { status: 401 })
  // lib/ai.ts reads ANTHROPIC_API_KEY
  // and starts with import 'server-only'
  return Response.json(await ask(user, req))
}
```

If one already leaked:

1. Find how it got out first: the prefix, a committed `.env`, a key pasted into code. Fix that, or the new key leaks the same way.
2. Then rotate it: new key in the provider's dashboard, swap it into `.env.local` and Vercel, redeploy, then delete the old key. This is the step that actually stops it.
3. Don't count on deleting the commit. GitHub's own docs say revoke or rotate first. Rewritten history can still live in clones, forks and cached views.

Check:

- [ ] `.env*` is in `.gitignore` (create-next-app adds it; check anyway).
- [ ] `git log --all -p -S "sk_live"` finds nothing. Same for `sb_secret_` and your AI key.
- [ ] Every `NEXT_PUBLIC_` value is something you'd print on a billboard.
- [ ] In Vercel, API keys are saved as type Secret (write-only after saving).

```sh
git log --all -p -S "sk_live"
git log --all -p -S "sb_secret_"
```

## 02 The database isn't open

With Supabase, the browser talks to your database directly. That's the whole point of it. So the only thing between a visitor and every row is row level security (RLS). Supabase's docs say it plainly: enable RLS on every table in an exposed schema.

What Supabase's own Security Advisor says about a table without it (lint 0013, `rls_disabled_in_public`, supabase.com/docs/guides/database/database-advisors):

> "Anyone with your project URL can read, edit, and delete all data in this table because Row-Level Security is not enabled."

Before, RLS off:

```sql
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users,
  body text
);
-- the publishable key can now
-- select, insert, update, delete
-- every row, for every user
```

After, RLS on plus a policy:

```sql
alter table public.notes
  enable row level security;

create policy "read own notes"
  on public.notes for select
  to authenticated
  using ( (select auth.uid()) = user_id );

-- then one each for insert (with check),
-- update and delete, same idea
```

The mistake seen most: you turn RLS on, the app shows nothing, so it gets turned off again "for now". Empty results are RLS working: with RLS on and no policy, the API returns nothing. Write the policy instead.

Keys:

- Fine in the browser: the publishable key (`sb_publishable_…`, or the legacy anon key). RLS decides what it can see.
- Server only, always: the secret key (`sb_secret_…`, or legacy `service_role`). It bypasses every policy you write.

Roles: if "admin" lives in `user_metadata`, the user can edit it themselves with `supabase.auth.updateUser`. Supabase's docs say to keep authorization data in `app_metadata`, which they can't change, or in your own table.

Check:

- [ ] Dashboard → Advisors → Security Advisor shows no "Table publicly accessible".
- [ ] Every table has RLS on, and a policy for each action it actually needs.
- [ ] The secret / `service_role` key only appears in files that never run in the browser.

## 03 Every request says who it is

A server action looks like a function. It's actually a public URL. Next.js's docs: treat them as reachable via direct POST requests, and verify auth inside each one. A login check on the page doesn't cover the action inside it.

For a request like `POST deleteNote(42)`, the server answers three questions in order:

| Step | Question | If it fails |
| --- | --- | --- |
| 1 | Who are you? (logged in) | 401 |
| 2 | Is it yours? (owns note 42) | 403 |
| 3 | Is it valid? (input checked) | 400 |

Only then does it do the work.

Before (`app/actions.ts`), anyone can delete anyone's note:

```ts
'use server'
export async function deleteNote(id: string) {
  await db.note.delete({ where: { id } })
}
```

After:

```ts
'use server'
export async function deleteNote(id: string) {
  const user = await getUser()
  if (!user) throw new Error('Unauthorized')
  const note = await db.note.findUnique({ where: { id } })
  if (note?.userId !== user.id) throw new Error('Forbidden')
  await db.note.delete({ where: { id } })
}
```

Step 2 is the one people skip. Checking "logged in" but not "is it theirs" has a name: IDOR (insecure direct object reference, in OWASP's cheat sheets).

## 04 The client can lie

Anything from the browser can be edited before it reaches you: form fields, URL params, headers, the body of a fetch. So the browser says what the person wants. The server decides the rest.

| What | Trusting the client | The server decides |
| --- | --- | --- |
| Price | `{ amount: 4900 }` from the form, straight into `price_data` | Client sends `plan: "pro"`. Server maps it to your Stripe `price_…` ID |
| Role | `?admin=true`, or a role in `user_metadata` | Read it on the server from `app_metadata` or your own table |
| User id | `userId` in the request body | Take it from the session, every time |

Check:

- [ ] Logged out, call each route and server action directly: every one refuses.
- [ ] In devtools, change a price or an id in the request: the server ignores it.

## 05 Webhooks prove they're Stripe

Your webhook URL is public. Anyone can POST "payment succeeded" to it. Stripe signs every event. Check the signature before you believe it.

Before (`app/api/stripe/route.ts`):

```ts
export async function POST(req: Request) {
  const event = await req.json()
  if (event.type === 'checkout.session.completed')
    await grantAccess(event.data.object)
  return new Response('ok')
}
```

After:

```ts
const body = await req.text() // raw body
const sig = req.headers.get('stripe-signature')!
let event
try {
  event = stripe.webhooks.constructEvent(
    body, sig, process.env.STRIPE_WEBHOOK_SECRET!)
} catch {
  return new Response('bad signature', { status: 400 })
}
```

Stripe needs the raw body: parse it first and verification fails. Events can also arrive twice, so log each `event.id` you handle and skip repeats.

## 06 Limits on anything that costs money

AI calls, emails, SMS, sign-ups. Each one is cents. A loop in someone's script is a loop on your card.

1. A firewall rule in front. Vercel WAF rate limiting is on every plan (Hobby gets one rule per project). Project → Firewall → Configure → New Rule, action Rate Limit, on `/api/chat`, keyed by IP.
2. A per-user count in your code. Before each AI call, check how many this user made today. Over the cap, return 429.
3. A monthly spend limit at the provider. The Claude Console has organization and workspace spend limits. Set one lower than the number that would hurt.

## 07 Uploads go where you decide

An upload is a stranger putting a file on your storage. Three settings handle most of it.

- The bucket is private. Supabase buckets are private by default. A public one means anyone with the URL can open the file.
- Size and type are capped on the bucket: `fileSizeLimit: '5MB'`, `allowedMimeTypes: ['image/*']`.
- Each user writes to their own folder, with a policy on `storage.objects` that checks `(storage.foldername(name))[1] = (select auth.jwt()->>'sub')`.

## 08 Packages you didn't write

Every `npm install` pulls in code from strangers. Checking it takes a minute.

- `npm audit` lists known holes in your packages. `npm audit fix` applies the safe updates. `--audit-level=high` fails on high and up.
- `npm audit fix --force` can install semver-major versions that break your app. npm's docs: if you're not sure what you want, don't use it.

```sh
npm audit
npm audit fix
npm audit --audit-level=high
```

## 09 Errors say nothing to strangers

Next.js hides server component errors in production. Your catch blocks don't.

Before:

```ts
} catch (err) {
  return Response.json(
    { error: err.message, stack: err.stack },
    { status: 500 })
}
```

After:

```ts
} catch (err) {
  console.error(err) // logs
  return Response.json(
    { error: 'something went wrong' },
    { status: 500 })
}
```

## 10 Claude Code runs safely too

Claude Code runs commands with your permissions. Never auto-approve pushes, deploys, production migrations or `curl … | sh`.

| Permission mode | What it does |
| --- | --- |
| `manual` (default) | Asks before edits and commands. Use it near production, money or user data. |
| `acceptEdits` | Edits files without asking. Other commands still ask. |
| `auto` | A classifier approves for you. The docs: it "does not guarantee safety". |
| `bypassPermissions` | No prompts, no checks. The docs: isolated containers and VMs only. |

`.claude/settings.json`:

```json
{
  "permissions": {
    "deny": ["Read(./.env)", "Read(./.env.*)"],
    "ask": ["Bash(git push *)", "Bash(vercel *)"]
  }
}
```

The deny rule covers Claude's file tools and commands like `cat`. It doesn't stop a script that opens the file itself.

Before every merge, run `/security-review`. It reads the diff between your branch and origin's default branch and flags injection, auth issues and data exposure. It needs an origin remote.

## Let Claude Code check all ten

Paste this into Claude Code, from your repo, and fill the brackets.

```text
You are a senior security engineer reviewing my [next.js + supabase + stripe] app the day before launch. You're careful, you never guess, and you show proof.

What I want to achieve: [my app, one line] goes live on [date]. Before real users and real money touch it, I want the ten checks below to pass.

How it should feel: a calm pre-flight check. I finish knowing what was wrong, what you changed, and how to see it myself.

The vision: read the repo first (routes, server actions, env usage, migrations, webhooks, uploads). Then go check by check, mark each PASS, FIXED or NEEDS ME, one commit per fix.
01 no secret in git history or in a NEXT_PUBLIC_ variable
02 RLS on every table, a policy per action, the secret key server-only
03 every route handler and server action checks who's asking and that it's theirs
04 prices, roles and user ids come from the server, never from the request
05 webhooks verify the signature on the raw body and skip repeat event ids
06 limits on AI calls, emails and sign-ups
07 uploads: private bucket, size and type caps, a per-user folder policy
08 npm audit: no high or critical left, nothing forced blindly
09 no error message or stack trace ever returned to the browser
10 [anything specific to my app]

What I don't want: no fake fixes: no commented-out checks, no RLS off "for now", no `any`. Don't rotate keys, push, deploy or migrate production. Tell me the step and I'll do it.

How: read before you write. Show before and after for every fix. If a check needs a dashboard (supabase, vercel, stripe), give me the exact clicks.

The goal: it's done when all ten are PASS or FIXED with proof (a test, a request that now gets 401 or 403, the audit output), and every NEEDS ME has its exact step.

Review: then attack it with only a browser and the publishable key. What could you still read, change, or run up a bill on? Fix that too. After, I'll run /security-review on the branch.
```

## Tick it before every launch

- [ ] 01 Leaked key rotated, not just deleted.
- [ ] 02 Security Advisor: no red.
- [ ] 03 Logged out, every action is refused.
- [ ] 04 Edited the price in devtools: still full price.
- [ ] 05 `whsec_` set in production, not just local.
- [ ] 06 WAF rule published, spend limit set.
- [ ] 07 Buckets private, size and type capped.
- [ ] 08 `npm audit` clean at high.
- [ ] 09 Broke a route on purpose: no stack shown.
- [ ] 10 `/security-review` run, findings fixed.

Ship it. Then check it again next time.

Sources: the Supabase, Next.js, Vercel, Stripe, GitHub, npm, OWASP and Claude Code documentation.
