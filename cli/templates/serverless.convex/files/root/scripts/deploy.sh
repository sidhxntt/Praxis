#!/bin/sh
# Production deploy in the fixed order:
#   1. environment variables (an operator sets values with the env:push:prod
#      script; this checks every required name exists, comparing names only)
#   2. `convex deploy`: type check, codegen, then schema and functions pushed
#      together (Convex validates the schema and the declared env as part of
#      the push, so a deploy that would break them is refused)
# CI runs this on main with CONVEX_DEPLOY_KEY; locally it targets production
# through your logged-in CLI.
#
# Usage: sh scripts/deploy.sh [--skip-secrets-check]
set -eu
cd "$(dirname "$0")/.."
CONVEX="node_modules/.bin/convex"
if [ ! -x "$CONVEX" ]; then
  echo "deploy: node_modules/.bin/convex is missing. Install dependencies first." >&2
  exit 1
fi

if [ "${1:-}" != "--skip-secrets-check" ]; then
  if [ -n "${CONVEX_DEPLOY_KEY:-}" ]; then sh scripts/verify-secrets.sh; else sh scripts/verify-secrets.sh --prod; fi
fi

"$CONVEX" deploy --typecheck enable
