#!/bin/sh
# Pushes the project to a throwaway local Convex backend and calls /health:
# schema, functions, crons, HTTP routes and the declared environment all have
# to be accepted by a real backend, and codegen runs as part of the push.
# No Convex account is needed (anonymous local deployment).
#
# CI runs it on a clean checkout. It creates and selects a throwaway local
# deployment and overwrites that deployment's variables with random values,
# so it refuses to run where a deployment is already selected (.env.local or
# .convex/ exists): run it in CI or in a fresh clone.
#
# Usage: sh scripts/local-backend-check.sh
set -eu
cd "$(dirname "$0")/.."
CONVEX="node_modules/.bin/convex"
CLOUD_PORT="${CONVEX_LOCAL_CLOUD_PORT:-3210}"
SITE_PORT="${CONVEX_LOCAL_SITE_PORT:-3211}"
export CONVEX_AGENT_MODE=anonymous

if [ ! -x "$CONVEX" ]; then
  echo "local-backend-check: node_modules/.bin/convex is missing. Install dependencies first." >&2
  exit 1
fi

if [ -f .env.local ] || [ -d .convex ]; then
  echo "local-backend-check: this checkout already selects a deployment (.env.local or .convex/ exists)." >&2
  echo "  It would overwrite that deployment's variables, so it runs only on a clean checkout (CI, or a fresh clone)." >&2
  exit 1
fi

server_pid=""
cleanup() {
  if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || true; wait "$server_pid" 2>/dev/null || true; fi
  # `convex dev` runs the backend as a child process; stop this project's one.
  pkill -f "convex-local-backend.*$(pwd)/.convex/" 2>/dev/null || true
}
trap cleanup EXIT

# 1. Create and select the local deployment. Its first push is expected to be
#    refused: the required variables are not set yet.
"$CONVEX" dev --once --local-cloud-port "$CLOUD_PORT" --local-site-port "$SITE_PORT" < /dev/null > /dev/null 2>&1 || true
if [ ! -f .env.local ]; then
  echo "local-backend-check: could not create a local deployment." >&2
  exit 1
fi

# 2. Throwaway values for the required variables (this backend only).
random() { node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))'; }
"$CONVEX" env set AUTH_ISSUER_URL "https://issuer.local-check.invalid" < /dev/null > /dev/null
"$CONVEX" env set AUTH_APPLICATION_ID "local-check" < /dev/null > /dev/null
"$CONVEX" env set RATE_LIMIT_SECRET "$(random)" < /dev/null > /dev/null
"$CONVEX" env set WEBHOOK_SECRET "$(random)" < /dev/null > /dev/null

# 3. The real push: type check, codegen, schema, functions, env validation.
"$CONVEX" dev --once --typecheck enable < /dev/null

# 4. Serve it and call /health.
"$CONVEX" dev --tail-logs disable < /dev/null > /dev/null 2>&1 &
server_pid=$!
# The CLI names the URL variables after the frontend it detects, so use the port.
site_url="http://127.0.0.1:$SITE_PORT"
for attempt in $(seq 1 60); do
  if body=$(curl -fsS "$site_url/health" 2>/dev/null); then
    echo "local-backend-check: GET $site_url/health -> $body"
    exit 0
  fi
  sleep 1
done
echo "local-backend-check: $site_url/health did not answer within 60 seconds." >&2
exit 1
