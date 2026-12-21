#!/bin/sh
# One command to check this backend, in the order `praxiflow verify` uses:
#   static   ESLint with the architecture rules, type check
#   tests    Vitest with convex-test (function tests + foundation suite)
#   secrets  when a deployment is selected or a deploy key is set: every
#            required variable exists there (names only)
#   runtime  with --runtime, on a clean checkout (CI or a fresh clone): push
#            to a throwaway local backend and call /health
#
# Usage: sh scripts/verify.sh [--runtime]
set -eu
cd "$(dirname "$0")/.."
BIN="node_modules/.bin"

step() {
  echo "verify: $1"
}

step "ESLint (architecture rules included)"
"$BIN/eslint" .
step "type check"
"$BIN/tsc" --noEmit -p convex/tsconfig.json
"$BIN/tsc" --noEmit -p tsconfig.json
step "tests"
"$BIN/vitest" run

if [ -n "${CONVEX_DEPLOY_KEY:-}" ] || grep -q '^CONVEX_DEPLOYMENT=' .env.local 2>/dev/null; then
  step "environment variables of the selected deployment (names only)"
  sh scripts/verify-secrets.sh
fi

if [ "${1:-}" = "--runtime" ]; then
  step "runtime: local backend push and /health"
  sh scripts/local-backend-check.sh
fi

echo "verify: ok"
