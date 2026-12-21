#!/bin/sh
# Dry run of the production deploy, in the deploy order, changing nothing:
#   1. credentials: a deploy key (CONVEX_DEPLOY_KEY) or a logged-in CLI
#   2. environment: every required variable exists in production (names only)
#   3. code: type check and bundle with `convex deploy --dry-run` (no push,
#      no codegen written)
#
# Usage: sh scripts/deploy-check.sh
set -eu
cd "$(dirname "$0")/.."
CONVEX="node_modules/.bin/convex"
if [ ! -x "$CONVEX" ]; then
  echo "deploy-check: node_modules/.bin/convex is missing. Install dependencies first." >&2
  exit 1
fi

if [ -n "${CONVEX_DEPLOY_KEY:-}" ]; then
  target="the deployment CONVEX_DEPLOY_KEY belongs to"
  set --
else
  target="this project's production deployment"
  set -- --prod
fi
echo "deploy-check: dry run against $target. Nothing will be changed."

echo "deploy-check [1/3] credentials"
if ! "$CONVEX" env list --names-only "$@" > /dev/null 2>&1; then
  echo "deploy-check: cannot reach $target. Run npx convex login (and npx convex dev once to link the project), or set CONVEX_DEPLOY_KEY." >&2
  echo "deploy-check: nothing was changed." >&2
  exit 1
fi

echo "deploy-check [2/3] environment variables (names only)"
if ! sh scripts/verify-secrets.sh "$@"; then
  echo "deploy-check: nothing was changed." >&2
  exit 1
fi

echo "deploy-check [3/3] type check and bundle (convex deploy --dry-run)"
if ! "$CONVEX" deploy --dry-run --codegen disable --typecheck enable; then
  echo "deploy-check: nothing was changed." >&2
  exit 1
fi

echo "deploy-check: ready to deploy. Nothing was changed."
