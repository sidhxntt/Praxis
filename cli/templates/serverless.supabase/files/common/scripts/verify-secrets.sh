#!/bin/sh
# Secret preflight: every secret name the Edge Functions read must exist in the
# target project before functions are deployed. It compares NAMES only and
# never prints a value.
#
# Names come from non-test code in supabase/functions: string literals on lines
# that call requireEnv( / Deno.env.get( (required) or optionalEnv( /
# featureEnabled( (optional). SUPABASE_* names are provided by the platform.
#
# Usage:
#   sh scripts/verify-secrets.sh                    compare with `supabase secrets list` (linked project)
#   sh scripts/verify-secrets.sh --env-file FILE    compare with the non-empty keys of a local env file
#   sh scripts/verify-secrets.sh --if-linked        as the first form, but skip when no project is linked
#   sh scripts/verify-secrets.sh --list             print the names the functions need, and stop
set -eu

cd "$(dirname "$0")/.."
FUNCTIONS_DIR="supabase/functions"
MODE="linked"
ENV_FILE=""

while [ $# -gt 0 ]; do
  case "$1" in
    --env-file) MODE="file"; ENV_FILE="${2:?--env-file needs a path}"; shift 2 ;;
    --if-linked) MODE="if-linked"; shift ;;
    --list) MODE="list"; shift ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
    *) echo "verify-secrets: unknown option $1" >&2; exit 2 ;;
  esac
done

names_on_lines() {
  find "$FUNCTIONS_DIR" -type f -name '*.ts' ! -name '*_test.ts' ! -name '*.test.ts' | sort | while read -r file; do
    grep -E "$1" "$file" || true
  done | grep -oE '"[A-Z][A-Z0-9_]{2,}"' | tr -d '"' | grep -v '^SUPABASE_' | sort -u || true
}

REQUIRED=$(names_on_lines 'requireEnv\(|Deno\.env\.get\(')
OPTIONAL=$(names_on_lines 'optionalEnv\(|featureEnabled\(' | while read -r name; do
  printf '%s\n' "$REQUIRED" | grep -qx "$name" || printf '%s\n' "$name"
done)

if [ "$MODE" = "list" ]; then
  for name in $REQUIRED; do echo "required  $name"; done
  for name in $OPTIONAL; do echo "optional  $name"; done
  exit 0
fi

linked() { [ -s supabase/.temp/project-ref ]; }

case "$MODE" in
  file)
    [ -f "$ENV_FILE" ] || { echo "verify-secrets: $ENV_FILE does not exist." >&2; exit 2; }
    # Keys with a non-empty value. Values are matched, never printed.
    AVAILABLE=$(grep -E '^[A-Za-z_][A-Za-z0-9_]*=.+' "$ENV_FILE" | cut -d= -f1 | sort -u || true)
    TARGET="$ENV_FILE"
    ;;
  linked|if-linked)
    if ! linked; then
      if [ "$MODE" = "if-linked" ]; then
        echo "verify-secrets: no linked project; skipped."
        exit 0
      fi
      echo "verify-secrets: no linked project. Run: supabase link --project-ref <project-ref>" >&2
      exit 2
    fi
    # The JSON output lists names with digests of the values; only names are kept.
    AVAILABLE=$(supabase secrets list --output-format json | node -e '
      let input = "";
      process.stdin.on("data", (chunk) => (input += chunk)).on("end", () => {
        const parsed = JSON.parse(input);
        const rows = Array.isArray(parsed) ? parsed : parsed.secrets ?? parsed.data ?? [];
        for (const row of rows) if (row && typeof row.name === "string") console.log(row.name);
      });
    ' | sort -u)
    TARGET="the linked project ($(cat supabase/.temp/project-ref))"
    ;;
esac

missing=0
for name in $REQUIRED; do
  if ! printf '%s\n' "$AVAILABLE" | grep -qx "$name"; then
    echo "missing   $name (required by supabase/functions; see supabase/.env.example)"
    missing=1
  fi
done
for name in $OPTIONAL; do
  printf '%s\n' "$AVAILABLE" | grep -qx "$name" || echo "not set   $name (optional)"
done

if [ "$missing" -ne 0 ]; then
  echo "verify-secrets: required secrets are missing in $TARGET." >&2
  exit 1
fi
echo "verify-secrets: every required secret name exists in $TARGET."
