# Social sign-in on Convex

Convex does not sign users in itself: it verifies the token of the provider
`convex/auth.config.ts` trusts (`AUTH_ISSUER_URL`, `AUTH_APPLICATION_ID`).
Social sign-in (Google, GitHub, Apple, ...) is therefore a setting of that
provider, and every social account reaches your functions the same way:
`requireUser(ctx)` returns the user, whose `id` is the provider's stable token
identifier, whichever social connection they used.

## Set it up

- [ ] In your auth provider, enable each social connection you want and give
      it the OAuth client the social provider issues (Google Cloud console,
      GitHub OAuth apps, ...). Use separate OAuth clients for development and
      production.
- [ ] Register the provider's callback URL at the social provider exactly as
      the auth provider shows it.
- [ ] Keep one account per person: turn on the auth provider's account
      linking by verified email, so signing in with Google and with GitHub
      does not create two users (two token identifiers).
- [ ] Do not read the social provider's own user id in Convex code. Store data
      against `user.id` from `requireUser(ctx)`.

## What Praxis checks

`tests/foundation.test.ts` and ESLint's `praxis/function-contract` keep
every public function behind `requireUser`, whatever connection the caller
signed in with; `docs/operations/manual-setup.md` lists the provider steps
with the rest of the dashboard-only configuration.
