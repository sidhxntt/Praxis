#!/bin/sh
# Deploys to the linked Supabase project in the one safe order:
#
#   1. secrets    supabase secrets set --env-file <file>   (then the name preflight)
#   2. database   supabase db push --remote
#   3. functions  supabase functions deploy
#
# A function deployed before its secrets or tables looks healthy and then fails
# at runtime, so this order never changes. CI runs this script on main.
#
# Needs: SUPABASE_ACCESS_TOKEN (or `supabase login`), SUPABASE_DB_PASSWORD, a
# linked project (`supabase link --project-ref <ref>`), and the secrets file
# SECRETS_ENV_FILE (default supabase/.env.production.local, gitignored).
set -eu

cd "$(dirname "$0")/.."
SECRETS_ENV_FILE="${SECRETS_ENV_FILE:-supabase/.env.production.local}"

if [ ! -s supabase/.temp/project-ref ]; then
  echo "deploy: no linked project. Run: supabase link --project-ref <project-ref>" >&2
  exit 2
fi
if [ -z "${SUPABASE_DB_PASSWORD:-}" ]; then
  echo "deploy: set SUPABASE_DB_PASSWORD (the database password of the linked project)." >&2
  exit 2
fi

echo "== 1/3 secrets"
if [ -f "$SECRETS_ENV_FILE" ]; then
  supabase secrets set --env-file "$SECRETS_ENV_FILE"
else
  echo "deploy: $SECRETS_ENV_FILE not found; keeping the project's current secrets."
fi
sh scripts/verify-secrets.sh

echo "== 2/3 database migrations"
supabase db push --remote --yes

echo "== 3/3 functions"
supabase functions deploy

echo "deploy: done."
