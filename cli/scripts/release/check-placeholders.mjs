#!/usr/bin/env node

// Release guard: fails while temporary placeholder content is in the templates.
//
//   node scripts/release/check-placeholders.mjs [templates-dir]
//
// foundation.design ships content copied from the Construct toolkit as a
// TEMPORARY placeholder (spec section 17). Every text file copied or derived
// from it carries a "construct-placeholder" comment, and the files that
// cannot carry one (fonts, images, audio, JSON) are listed in a
// construct-placeholder.json manifest. This script exits 1 while any marker
// or manifest exists under cli/templates, so `npm publish` (prepublishOnly)
// and the release checklist in RELEASING.md stop until the content is
// replaced. It is deliberately not part of `npm test` or `npm run check`:
// both pass during development while the placeholder is in place. It also
// fails while a landing-page template's media.lock.json names no commit to
// download from (npm run ui:media -- pin).

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const MARKER = "construct-placeholder";
export const MANIFEST = `${MARKER}.json`;

/** Every placeholder marker and manifest under `root`, as POSIX paths relative to it. */
export async function findPlaceholders(root) {
  const found = [];
  async function walk(relative) {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (entry.name === "node_modules") continue;
        await walk(child);
        continue;
      }
      if (!entry.isFile()) continue;
      if (entry.name === MANIFEST) {
        found.push({ file: child, kind: "manifest" });
        continue;
      }
      const raw = await readFile(path.join(root, child));
      if (raw.includes(MARKER)) found.push({ file: child, kind: "marker" });
    }
  }
  await walk("");
  return found;
}

/** The report for a list of findings, grouped by template folder. */
export function describe(found) {
  const byTemplate = new Map();
  for (const item of found) {
    const template = item.file.split("/")[0];
    const entry = byTemplate.get(template) ?? { markers: 0, manifests: [] };
    if (item.kind === "manifest") entry.manifests.push(item.file);
    else entry.markers += 1;
    byTemplate.set(template, entry);
  }
  return [...byTemplate].map(([template, entry]) =>
    `- ${template}: ${entry.markers} file(s) with a ${MARKER} marker${entry.manifests.length ? `, manifest ${entry.manifests.join(", ")}` : ""}`);
}

/** Landing-page templates whose media has no address yet, so nobody could download their film. */
export async function findUnpinnedMedia(root) {
  const unpinned = [];
  for (const name of (await readdir(root)).sort()) {
    if (!name.startsWith("ui.")) continue;
    const lock = await readFile(path.join(root, name, "media.lock.json"), "utf8").then(JSON.parse, () => undefined);
    if (lock && !lock.base) unpinned.push(name);
  }
  return unpinned;
}

async function main() {
  const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "../../templates"));
  const unpinned = await findUnpinnedMedia(root);
  if (unpinned.length > 0) {
    console.error(`Release blocked: the media of ${unpinned.join(", ")} names no commit to download from. Commit it, then run: npm --workspace cli run ui:media -- pin`);
    process.exitCode = 1;
  }
  const found = await findPlaceholders(root);
  if (found.length === 0) {
    console.log(`No ${MARKER} content in ${root}.`);
    return;
  }
  console.error(
    `Release blocked: ${found.length} placeholder file(s) under ${root} hold temporary content copied from the Construct toolkit.\n`
    + `${describe(found).join("\n")}\n`
    + "Replace that content with Praxis's own (spec section 17, foundation.design) and delete the markers and the manifest before publishing.",
  );
  process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
