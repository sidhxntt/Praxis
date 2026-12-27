#!/usr/bin/env node
// Self-hosts the landing-page templates' typefaces. scripts/ui/fonts.json pins
// the @fontsource package and version of each family and names the templates
// that use it. This script downloads those exact package versions from the npm
// registry and copies the latin and latin-ext WOFF2 files, with the family's
// licence, into templates/ui.catalog/fonts/<family>/, once per family however
// many templates use it. Each template's manifest copies its families from there
// into the project's public/fonts/, which it serves from /fonts/. Existing files
// are kept unless you pass --force.
//
//   node scripts/ui/fetch-fonts.mjs             every family
//   node scripts/ui/fetch-fonts.mjs omni duck   the families of some templates
import { execFile } from "node:child_process";
import { access, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { FONT_STORE, fontFiles, licenceText, loadFontRegistry } from "./design.mjs";
import { templatesRoot } from "./hero-targets.mjs";

const run = promisify(execFile);
const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((arg) => !arg.startsWith("--"));

const registry = await loadFontRegistry();
const wanted = Object.entries(registry).filter(([, entry]) => only.length === 0 || entry.templates.some((id) => only.includes(id)));

const work = await mkdtemp(path.join(os.tmpdir(), "praxis-fonts-"));
const unpacked = new Map();
let copied = 0;
let kept = 0;
try {
  for (const [family, entry] of wanted) {
    const target = path.join(templatesRoot, FONT_STORE, entry.slug);
    await mkdir(target, { recursive: true });
    for (const file of fontFiles({ family }, entry)) {
      const destination = path.join(target, file);
      if (!force && await exists(destination)) {
        kept += 1;
        continue;
      }
      await copyFile(path.join(await unpack(entry), "files", file), destination);
      copied += 1;
    }
    const licence = path.join(target, "LICENSE.txt");
    if (force || !await exists(licence)) await writeFile(licence, licenceText(family, entry, await packageLicence(entry)));
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
console.log(`${copied} font files copied, ${kept} already present.`);

async function unpack(entry) {
  const key = `${entry.package}@${entry.version}`;
  if (unpacked.has(key)) return unpacked.get(key);
  const dir = path.join(work, entry.slug);
  await mkdir(dir, { recursive: true });
  const { stdout } = await run("npm", ["pack", key, "--silent", "--pack-destination", dir], { cwd: dir });
  const tarball = path.join(dir, stdout.trim().split("\n").pop());
  await run("tar", ["-xzf", tarball, "-C", dir]);
  const root = path.join(dir, "package");
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  if (manifest.name !== entry.package || manifest.version !== entry.version) {
    throw new Error(`${key}: npm returned ${manifest.name}@${manifest.version}`);
  }
  unpacked.set(key, root);
  return root;
}

async function packageLicence(entry) {
  try {
    return await readFile(path.join(await unpack(entry), "LICENSE"), "utf8");
  } catch {
    return "";
  }
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}
