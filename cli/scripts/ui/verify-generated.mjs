#!/usr/bin/env node
// Checks that every UI template ships its hero exactly as its brief gives it
// (a hero built on a core, files/core-ts/: its JavaScript is the transpile of
// its TypeScript and its CSS is the brief's, byte for byte; otherwise):
// the TypeScript component is byte-for-byte the brief's ```tsx block, the
// JavaScript one is that same code with only its types removed, and the
// manifest and template.json agree with the brief. It also checks the design
// reference: DESIGN.md and theme.css are current (build-design.mjs), every
// font a hero declares is self-hosted, nothing loads from a font CDN, and
// interface sound is off unless asked for.
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBrief, stripTypes } from "./add-template.mjs";
import { checkDesign } from "./build-design.mjs";
import { FONT_STORE, parseProps } from "./design.mjs";
import { coreFile, hasCore } from "./hero-targets.mjs";
import { checkHero } from "./transpile-hero.mjs";

/** The hero's stylesheet: the template literal assigned to `const css` (or `CSS`), if it has one. */
function cssOf(source) {
  return source.match(/\nconst (?:css|CSS) = `([\s\S]*?)`;\n/)?.[1];
}

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const templatesRoot = path.join(cliRoot, "templates");
const problems = [];
let checked = 0;

for (const name of (await readdir(templatesRoot)).sort()) {
  if (!name.startsWith("ui.") || name === "ui.catalog") continue;
  const root = path.join(templatesRoot, name);
  const brief = parseBrief(await readFile(path.join(root, "brief.txt"), "utf8"));
  const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8"));
  if (hasCore(root)) {
    // A hero built on a core: its JavaScript is the transpile of its TypeScript,
    // and the core keeps the brief's CSS byte for byte (the look must not change).
    problems.push(...await checkHero(root));
    const core = await readFile(path.join(root, "files", "core-ts", coreFile(name.slice(3))), "utf8").catch(() => "");
    if (!core) problems.push(`${name}/files/core-ts/${coreFile(name.slice(3))} is missing`);
    const briefCss = cssOf(brief.source);
    if (briefCss !== undefined && cssOf(core) !== briefCss) problems.push(`${name}: the core's css differs from the brief's; the look must not change`);
  } else {
    const js = stripTypes(brief.source, `${brief.component}.tsx`);
    const files = {
      [`files/next-ts/components/${brief.component}.tsx`]: brief.source,
      [`files/vite-ts/src/components/${brief.component}.tsx`]: brief.source,
      [`files/next-js/components/${brief.component}.jsx`]: js,
      [`files/vite-js/src/components/${brief.component}.jsx`]: js,
    };
    for (const [relative, expected] of Object.entries(files)) {
      let actual;
      try { actual = await readFile(path.join(root, relative), "utf8"); } catch { actual = undefined; }
      if (actual !== expected) problems.push(`${name}/${relative} differs from its brief`);
    }
  }
  if (template.name !== brief.name) problems.push(`${name}/template.json name differs from its brief`);
  if (template.component !== brief.component) problems.push(`${name}/template.json component differs from its brief`);
  if (JSON.stringify(template.images) !== JSON.stringify(brief.images)) problems.push(`${name}/template.json pictures differ from its brief`);
  if (/fonts\.(googleapis|gstatic)\.com/.test(brief.source)) problems.push(`${name} loads fonts from Google Fonts; self-host them`);
  for (const [, url] of brief.source.matchAll(/url\("(\/fonts\/[^"]+)"\)/g)) {
    // /fonts/<family>/<file> comes from the shared store, through a font overlay in the manifest.
    const [, family, file] = url.split("/").filter(Boolean);
    const copies = manifest.overlays.some((overlay) => overlay.source === `../${FONT_STORE}/${family}`);
    try { await access(path.join(templatesRoot, FONT_STORE, family, file)); } catch { problems.push(`${name} declares ${url}, which it does not ship`); }
    if (!copies) problems.push(`${name} declares ${url}, but its manifest does not copy ${FONT_STORE}/${family}`);
  }
  const sound = parseProps(brief.source, `${brief.component}.tsx`).find((prop) => prop.name === "sound");
  if (sound && sound.default !== "false") problems.push(`${name}: sound must default to false (is ${sound.default})`);
  checked += 1;
}

problems.push(...await checkDesign());

if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.log(`${checked} UI templates match their briefs exactly; design references, fonts and sound defaults are current.`);
}
