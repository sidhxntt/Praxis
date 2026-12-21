# supabase/tests

pgTAP suites that run against the local database with `supabase test db` (after `supabase start`).

## Rules

- Every file runs inside `begin; … rollback;` with `select plan(n);` and `select * from finish();`, so it leaves nothing behind.
- Exercise row level security as a real role: `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}';`, then `reset role` for fixtures and checks.
- Assert function lockdown with `has_function_privilege(...)`, not by calling and catching a permission error (some local Postgres images crash on an execute-permission denial).
- One suite per feature, `NN_<feature>_test.sql`: the owner can do what the policies allow, a stranger cannot, `anon` cannot.

## What each file locks down

| File | Guarantees |
|---|---|
| `00_foundation_test.sql` | Every table in `public` and `private` has row level security enabled; `anon` and `authenticated` hold no privilege on the `private` schema or its tables; the limiter, idempotency and retention functions are executable by `service_role` only; every `security definer` function in `public` fixes its `search_path` and none is executable by `anon`; the limiter allows exactly `limit` requests per window and refuses raw subjects; an idempotent replay returns the first response, a different request conflicts and a server error releases the key; the operational policy is a single row. |

## Run

```bash
supabase start           # the full local stack, or: supabase start -x <services you do not need>
supabase test db         # every file in this folder
supabase test db supabase/tests/00_foundation_test.sql
```

A table added without row level security fails `00_foundation_test.sql`.
