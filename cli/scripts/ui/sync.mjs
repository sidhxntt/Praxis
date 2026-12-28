#!/usr/bin/env node
// Everything between editing a template and testing it, in order: the media
// lock and packaged stills, the generated pages, wrappers and design files, the
// JavaScript, then the checks. It writes only templates/ui.<id>/.
//
//   node scripts/ui/sync.mjs omni        one template
//   node scripts/ui/sync.mjs --all       every template, the starters and the kit
import path from "node:path";
import { writeDesign } from "./build-design.mjs";
import { namedTemplates, templatesRoot } from "./hero-targets.mjs";
import { writeLock } from "./media.mjs";
import { transpileKit, writeHero } from "./transpile-hero.mjs";
import { verifyTemplates } from "./verify-generated.mjs";

const args = process.argv.slice(2);
const all = args.includes("--all");
if (args.length !== 1) {
  console.error("Usage: node scripts/ui/sync.mjs (<template> | --all)");
  process.exit(2);
}
const ids = all ? [] : args;
if (all) await transpileKit();
for (const id of namedTemplates(ids)) await writeLock(id);
await writeDesign(ids);
for (const id of namedTemplates(ids)) await writeHero(path.join(templatesRoot, `ui.${id}`));
const { problems, names } = await verifyTemplates(ids);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${names.join(", ")}: in sync.`);
}
