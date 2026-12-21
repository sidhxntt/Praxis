#!/bin/sh
# Secret preflight: every environment variable the Convex code needs exists in
# the target deployment. Compares NAMES only: it never reads, prints or stores
# a value.
#
# Needed names = the required (non-v.optional) names declared in
# convex/convex.config.ts + every process.env.NAME read by deployed code in
# convex/ (tests and generated code excluded).
# Present names = `npx convex env list --names-only` for the target.
#
# Usage: sh scripts/verify-secrets.sh [--prod | --deployment <name>]
#   No flag: the deployment CONVEX_DEPLOY_KEY points at, or the one in .env.local.
set -eu
cd "$(dirname "$0")/.."
CONVEX="node_modules/.bin/convex"
if [ ! -x "$CONVEX" ]; then
  echo "verify-secrets: node_modules/.bin/convex is missing. Install dependencies first." >&2
  exit 1
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Required names declared in convex.config.ts: `NAME: v.…` lines that are not v.optional(…).
grep -E '^[[:space:]]+[A-Z][A-Z0-9_]*:[[:space:]]*v\.' convex/convex.config.ts \
  | grep -v 'v\.optional(' \
  | sed -E 's/^[[:space:]]+([A-Z][A-Z0-9_]*):.*/\1/' > "$work/declared"

# process.env.NAME reads in deployed code.
find convex -name '*.ts' -not -path 'convex/_generated/*' -not -name '*.test.ts' -not -name '*.d.ts' \
  -exec grep -hoE 'process\.env\.[A-Z][A-Z0-9_]*' {} + 2>/dev/null \
  | sed 's/process\.env\.//' > "$work/read" || true

sort -u "$work/declared" "$work/read" > "$work/needed"

if ! "$CONVEX" env list --names-only "$@" > "$work/listing" 2> "$work/error"; then
  echo "verify-secrets: could not list the target deployment's variable names." >&2
  echo "  Log in (npx convex login), run npx convex dev once to select a deployment, or set CONVEX_DEPLOY_KEY." >&2
  sed 's/^/  convex: /' "$work/error" >&2
  exit 1
fi
grep -oE '^[A-Za-z_][A-Za-z0-9_]*' "$work/listing" | sort -u > "$work/present" || true

missing=$(comm -23 "$work/needed" "$work/present")
if [ -n "$missing" ]; then
  echo "verify-secrets: the target deployment is missing these variables:" >&2
  for name in $missing; do
    echo "  $name   fix: npx convex env set $name <value> $*" >&2
  done
  echo "  (or put them in .env.production.local / .env.development.local and run the env:push script)" >&2
  exit 1
fi
echo "verify-secrets: all $(wc -l < "$work/needed" | tr -d ' ') required variables are set (names compared; no values read)."
