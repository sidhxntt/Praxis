#!/usr/bin/env bash
# Publishes tiny redirect packages for the npm names people type when they mean
# praxiflow: praxisflow, praxis-flow and praxissflow. Each one installs
# praxiflow and forwards its command line to it, so `npx praxisflow` runs the
# real CLI instead of whatever a stranger could publish under that name.
#
# Run it once, as the owner, from a shell logged in to npm (`npm login`):
#
#   scripts/register-lookalike-names.sh --dry-run   # build and `npm publish --dry-run` only
#   scripts/register-lookalike-names.sh             # publish, then deprecate each name
#
# A name of ours that lacks VERSION gets it published; one that has it, or that
# someone else owns, is left alone. Raise VERSION whenever TARGET_RANGE changes.
# Nothing in CI runs this script.
set -euo pipefail

NAMES=(praxisflow praxis-flow praxissflow)
TARGET="praxiflow"
TARGET_RANGE=">=2.0.0"
VERSION="1.0.1"
REPOSITORY="https://github.com/sidhxntt/Praxis"
DEPRECATION="This name only redirects to ${TARGET}. Run: npx ${TARGET}"

dry_run=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    -h|--help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown argument: $arg (use --dry-run or --help)" >&2
      exit 2
      ;;
  esac
done

if ! command -v npm >/dev/null 2>&1; then
  echo "npm is not on PATH." >&2
  exit 1
fi

if [ "$dry_run" -eq 0 ]; then
  if ! owner="$(npm whoami 2>/dev/null)"; then
    echo "Not logged in to npm. Run 'npm login' with the account that owns ${TARGET}, then rerun." >&2
    exit 1
  fi
  echo "Publishing as npm user: ${owner}"
fi

npm_logs="$(npm config get cache)/_logs"
workdir="$(mktemp -d "${TMPDIR:-/tmp}/praxis-lookalikes.XXXXXX")"
trap 'rm -rf "$workdir"' EXIT

for name in "${NAMES[@]}"; do
  if npm view "$name" name >/dev/null 2>&1; then
    if [ "$dry_run" -eq 0 ] && ! npm owner ls "$name" 2>/dev/null | cut -d' ' -f1 | grep -qx "$owner"; then
      echo "skip  ${name}: on npm and not ours (check who owns it: npm owner ls ${name})"
      continue
    fi
    if [ -n "$(npm view "${name}@${VERSION}" version 2>/dev/null)" ]; then
      if [ "$dry_run" -eq 0 ] && [ -z "$(npm view "${name}@${VERSION}" deprecated 2>/dev/null)" ]; then
        # From an earlier run that stopped before deprecating it.
        echo "deprecate ${name}@${VERSION}"
        npm deprecate "${name}@${VERSION}" "$DEPRECATION"
      else
        echo "skip  ${name}: ${VERSION} is already on npm"
      fi
      continue
    fi
  fi

  dir="${workdir}/${name}"
  mkdir -p "$dir"

  cat > "${dir}/package.json" <<JSON
{
  "name": "${name}",
  "version": "${VERSION}",
  "description": "Redirect to ${TARGET}, the Praxis project generator. Use: npx ${TARGET}",
  "license": "SEE LICENSE IN LICENSE.txt",
  "repository": { "type": "git", "url": "git+${REPOSITORY}.git" },
  "homepage": "${REPOSITORY}#readme",
  "bin": { "${name}": "index.js" },
  "files": ["index.js", "README.md", "LICENSE.txt"],
  "engines": { "node": ">=20" },
  "dependencies": { "${TARGET}": "${TARGET_RANGE}" }
}
JSON

  cat > "${dir}/index.js" <<'JS'
#!/usr/bin/env node
// Forwards to the real CLI with the same arguments and exit code.
const { spawnSync } = require("node:child_process");
const cli = require.resolve("praxiflow/dist/index.js");
process.stderr.write("Note: the Praxis CLI is published as praxiflow. Next time run: npx praxiflow\n");
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], { stdio: "inherit" });
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status === null ? 1 : result.status);
JS
  chmod 755 "${dir}/index.js"
  cp "$(dirname "$0")/../LICENSE.txt" "${dir}/LICENSE.txt"

  cat > "${dir}/README.md" <<MD
# ${name}

This name is held by the Praxis maintainers so that nobody else can publish
under it. The Praxis CLI is **[${TARGET}](https://www.npmjs.com/package/${TARGET})**:

\`\`\`bash
npx ${TARGET}
\`\`\`

Installing or running \`${name}\` installs ${TARGET} and runs it with the same
arguments. Source: ${REPOSITORY}
MD

  if [ "$dry_run" -eq 1 ]; then
    echo "dry   ${name}"
    (cd "$dir" && npm publish --dry-run --access public)
    continue
  fi

  echo "publish ${name}@${VERSION}"
  # npm runs in the terminal itself (no captured output) so its two-factor
  # prompt, a browser link or a code, works. On failure the reason is read
  # from the debug log npm just wrote.
  if ! (cd "$dir" && npm publish --access public); then
    latest_log="$(ls -t "${npm_logs}"/*-debug-0.log 2>/dev/null | head -n 1)"
    if [ -n "$latest_log" ] && grep -q "too similar to existing package" "$latest_log"; then
      # npm's own name-similarity rule refuses this name to every publisher,
      # so nobody else can take it either.
      echo "safe  ${name}: npm refuses it as too similar to an existing package"
      continue
    fi
    echo "npm publish failed for ${name}; see the error above." >&2
    exit 1
  fi
  # npm can take a few minutes to make a new package visible; deprecating
  # before then fails with "No version found".
  for _ in $(seq 1 30); do
    npm view "${name}@${VERSION}" version >/dev/null 2>&1 && break
    echo "wait  ${name}@${VERSION} is still being processed by npm"
    sleep 10
  done
  # Deprecation shows the real name on every install; the package keeps working.
  npm deprecate "${name}@${VERSION}" "$DEPRECATION"
done

echo "Done. Check with: npm view <name> for each of: ${NAMES[*]}"
