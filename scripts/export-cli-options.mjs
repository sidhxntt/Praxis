#!/usr/bin/env node
// Writes web/lib/cli-options.json from the built CLI's `praxiflow options --json`:
// every question, value, default, combination rule, constraint and capability
// group, exactly as the CLI prints them (schema version 4). The website's
// questionnaire (web/lib/questionnaire.ts) reads only this file, so it cannot
// drift from the CLI.
//
//   npm run build:cli && npm run web:options          # regenerate
//   npm run build:cli && npm run web:options:check    # fail when the committed file differs
//
// cli/tests/cli/webQuestionnaire.test.ts makes the same comparison without a build.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = path.join(root, "cli", "dist", "index.js");
const target = path.join(root, "web", "lib", "cli-options.json");
const relativeTarget = path.relative(root, target);

/** The file's text: the catalog as two-space JSON with a trailing newline. */
export function formatWebOptions(catalog) {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}

function main() {
  if (!existsSync(cli)) {
    console.error("cli/dist/index.js is missing. Build the CLI first: npm run build:cli");
    process.exit(1);
  }
  const output = formatWebOptions(JSON.parse(execFileSync(process.execPath, [cli, "options", "--json"], { encoding: "utf8" })));
  if (process.argv.includes("--check")) {
    const existing = existsSync(target) ? readFileSync(target, "utf8") : "";
    if (existing !== output) {
      console.error(`${relativeTarget} differs from \`praxiflow options --json\`. Run: npm run build:cli && npm run web:options`);
      process.exit(1);
    }
    console.log(`${relativeTarget} matches the CLI.`);
  } else {
    writeFileSync(target, output);
    console.log(`Wrote ${relativeTarget}.`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
