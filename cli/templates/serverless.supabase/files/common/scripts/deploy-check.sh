#!/bin/sh
# Deploy dry run: checks everything scripts/deploy.sh needs, in the same order
# (CLI version -> login -> linked project -> secrets -> pending migrations ->
# functions), and changes nothing. Needs SUPABASE_ACCESS_TOKEN (or
# `supabase login`) and SUPABASE_DB_PASSWORD for the migration check.
set -u

cd "$(dirname "$0")/.." || exit 2
trap 'echo "deploy-check: nothing was changed."' EXIT

failed=0
step() { printf '\n== %s\n' "$1"; }
fail() { echo "FAIL  $1"; failed=1; }
pass() { echo "ok    $1"; }

step "Supabase CLI version"
pinned=$(node -p 'const p = require("./package.json"); (p.devDependencies || {}).supabase || ""' 2>/dev/null || true)
installed=$(supabase --version 2>/dev/null | head -n 1 | tr -d 'v[:space:]' || true)
if [ -z "$installed" ]; then
  fail "the supabase CLI is not installed; run your package manager's install"
elif [ -n "$pinned" ] && [ "$installed" != "$pinned" ]; then
  fail "supabase CLI $installed is running, package.json pins $pinned"
else
  pass "supabase CLI $installed"
fi

step "Login"
if [ -n "${SUPABASE_ACCESS_TOKEN:-}" ] || supabase projects list >/dev/null 2>&1; then
  pass "authenticated with the Supabase API"
else
  fail "not logged in: run 'supabase login' or set SUPABASE_ACCESS_TOKEN"
fi

step "Linked project"
if [ -s supabase/.temp/project-ref ]; then
  pass "linked to $(cat supabase/.temp/project-ref)"
  linked=1
else
  fail "no linked project: run 'supabase link --project-ref <project-ref>'"
  linked=0
fi

step "Secrets (names only)"
if [ "$linked" -eq 1 ]; then
  sh scripts/verify-secrets.sh || fail "required secrets are missing (see above)"
else
  sh scripts/verify-secrets.sh --list
  fail "cannot compare secret names without a linked project"
fi

step "Pending migrations"
if [ "$linked" -eq 0 ]; then
  fail "skipped: no linked project"
elif [ -z "${SUPABASE_DB_PASSWORD:-}" ]; then
  fail "set SUPABASE_DB_PASSWORD to list pending migrations"
elif supabase db push --remote --dry-run; then
  pass "the migrations above would be applied by 'supabase db push --remote'"
else
  fail "'supabase db push --remote --dry-run' failed"
fi

step "Functions that would be deployed"
grep -E '^\[functions\.[A-Za-z0-9_-]+\]' supabase/config.toml | sed -e 's/^\[functions\./      /' -e 's/\]$//'

if [ "$failed" -ne 0 ]; then
  printf '\ndeploy-check: not ready to deploy.\n' >&2
  exit 1
fi
printf '\ndeploy-check: ready. Deploy runs: secrets -> supabase db push -> supabase functions deploy.\n'
