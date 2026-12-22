#!/usr/bin/env node
/**
 * Lists the npm packages the templates pin that npm marks as deprecated, and
 * exits 1 when there is one. It asks the registry, so it is a manual check
 * before pinning or bumping a template dependency, not part of `npm test`.
 *
 *   node cli/scripts/deprecated-npm.mjs            # every exact pin in cli/templates
 *   node cli/scripts/deprecated-npm.mjs --json     # the same, as JSON
 *
 * It reads the `packages` entries of every template manifest and every
 * package.json under cli/templates, and checks each exact version
 * (`npm view <name>@<version> deprecated`). Ranges, tokens and workspace
 * references are skipped.
 */
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const templates = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "templates");
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const SECTIONS = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];

async function* files(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory() && entry.name !== "node_modules") yield* files(full);
    else if (entry.isFile() && (entry.name === "package.json" || entry.name === "manifest.json")) yield full;
  }
}

/** name@version -> the files that pin it. */
const pins = new Map();
const add = (name, version, file) => {
  if (typeof version !== "string" || !EXACT.test(version)) return;
  const key = `${name}@${version}`;
  pins.set(key, [...(pins.get(key) ?? []), path.relative(templates, file)]);
};

for await (const file of files(templates)) {
  let json;
  try {
    json = JSON.parse(await readFile(file, "utf8"));
  } catch {
    continue; // a package.json with template tokens that is not JSON yet
  }
  const blocks = path.basename(file) === "manifest.json" ? (json.packages ?? []) : [json];
  for (const block of blocks) {
    for (const section of SECTIONS) {
      for (const [name, version] of Object.entries(block?.[section] ?? {})) add(name, version, file);
    }
  }
}

const deprecated = [];
const queue = [...pins.keys()].sort();
async function worker() {
  for (let key = queue.shift(); key !== undefined; key = queue.shift()) {
    const { stdout } = await run("npm", ["view", key, "deprecated", "--json"], { maxBuffer: 1 << 20 }).catch((error) => {
      throw new Error(`npm view ${key} failed: ${error.stderr || error.message}`);
    });
    const message = stdout.trim() ? JSON.parse(stdout) : undefined;
    if (message) deprecated.push({ package: key, message, files: pins.get(key) });
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
deprecated.sort((a, b) => a.package.localeCompare(b.package));

if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ checked: pins.size, deprecated }, null, 2));
} else {
  console.log(`Checked ${pins.size} pinned npm packages in cli/templates.`);
  for (const entry of deprecated) console.log(`deprecated  ${entry.package}  (${entry.files.join(", ")}): ${entry.message}`);
  if (deprecated.length === 0) console.log("None is deprecated.");
}
process.exitCode = deprecated.length > 0 ? 1 : 0;
