#!/usr/bin/env node
// Writes what every frontend Praxis generates is designed from:
//
// - each landing-page template (templates/ui.<id>): manifest.json (its files,
//   fonts, media lock and scripts), files/shared/DESIGN.md and NOTICE, and for
//   each framework theme.css, the page and the wrapper around its core;
// - the plain starter (templates/styling.tailwind-shadcn): DESIGN.md and
//   theme.css for each of the five frameworks, from scripts/ui/starter-design.json.
//
// It reads template.json, design.md, media.lock.json (media.mjs writes it) and
// the core's Props. The fonts come from fetch-fonts.mjs. `npm run ui:verify`
// checks that every file here is current.
//
//   node scripts/ui/build-design.mjs            everything
//   node scripts/ui/build-design.mjs omni       one template, nothing else
import { access, mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { coreFile, heroTargetsFor, KIT, namedTemplates, templateFrameworks, templateIds, templatesRoot } from "./hero-targets.mjs";
import {
  designMarkdown,
  FONT_STORE,
  fontFiles,
  heroManifest,
  loadFontRegistry,
  parseProps,
  templateFonts,
  themeCss,
} from "./design.mjs";
import { wrapperFiles } from "./wrappers.mjs";

const scriptRoot = path.dirname(fileURLToPath(import.meta.url));

const STARTERS = [
  { dir: "next", name: "Next.js", theme: "app/theme.css", globals: "app/globals.css", button: "`components/ui/button.tsx` (`.jsx` in JavaScript)" },
  { dir: "vite", name: "Vite", theme: "src/theme.css", globals: "src/index.css", button: "`src/components/ui/button.tsx` (`.jsx` in JavaScript)" },
  { dir: "vue", name: "Vue", theme: "src/theme.css", globals: "src/index.css", button: "`src/components/ui/Button.vue`" },
  { dir: "astro", name: "Astro", theme: "src/styles/theme.css", globals: "src/styles/global.css", button: "`src/components/ui/Button.astro`" },
  { dir: "angular", name: "Angular", theme: "src/theme.css", globals: "src/styles.css", button: "`src/app/components/ui/button.ts`" },
];

/**
 * Every generated design file, as { path relative to templates/: contents }.
 * With template ids, only theirs.
 */
export async function designOutputs(ids = []) {
  const registry = await loadFontRegistry();
  const outputs = {};
  for (const id of namedTemplates(ids)) Object.assign(outputs, await templateOutputs(id, registry));
  if (ids.length) return outputs;
  const starter = JSON.parse(await readFile(path.join(scriptRoot, "starter-design.json"), "utf8"));
  for (const target of STARTERS) {
    const template = { name: starter.name, description: starter.description };
    const root = path.join("styling.tailwind-shadcn", "files", target.dir);
    outputs[path.join(root, target.theme)] = themeCss({ title: `${starter.name} (${target.name})`, design: starter.design, registry });
    outputs[path.join(root, "DESIGN.md")] = designMarkdown({
      template,
      design: starter.design,
      registry,
      prose: `# ${starter.name} design system\n`,
      paths: { framework: target.dir, theme: `\`${target.theme}\``, globals: `\`${target.globals}\``, button: target.button },
    });
  }
  return outputs;
}

async function templateOutputs(id, registry) {
  const name = `ui.${id}`;
  const root = path.join(templatesRoot, name);
  const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
  if (!template.design) throw new Error(`${name}/template.json has no "design" tokens`);
  const lock = JSON.parse(await readFile(path.join(root, "media.lock.json"), "utf8").catch(() => {
    throw new Error(`${name}/media.lock.json is missing (run node scripts/ui/media.mjs lock ${id})`);
  }));
  const core = await readFile(path.join(root, "files", "core-ts", coreFile(id)), "utf8");
  const props = parseProps(core, coreFile(id));
  const fonts = templateFonts(template, registry);
  const frameworks = templateFrameworks(template);
  const outputs = {};
  outputs[path.join(name, "manifest.json")] = `${JSON.stringify(heroManifest(template, { fonts, registry, frameworks, lock }), null, 2)}\n`;
  const theme = themeCss({ title: template.name, design: template.design, registry, fonts });
  for (const target of heroTargetsFor(frameworks)) outputs[path.join(name, "files", target.dir, target.theme)] = theme;
  for (const [file, contents] of Object.entries(wrapperFiles(template, props, frameworks))) outputs[path.join(name, "files", file)] = contents;
  outputs[path.join(name, "files", "shared", "NOTICE")] = templateNotice(template, fonts, registry);
  outputs[path.join(name, "files", "shared", "DESIGN.md")] = designMarkdown({
    template,
    design: template.design,
    registry,
    prose: await readFile(path.join(root, "design.md"), "utf8"),
    props,
    paths: pagePaths(id, template.component, frameworks),
  });
  return outputs;
}

/** DESIGN.md's file references, for each framework: the wrapper, the page that renders it, the tokens. */
function pagePaths(id, component, frameworks) {
  const names = { next: "Next.js", vite: "Vite", vue: "Vue", astro: "Astro", angular: "Angular" };
  const targets = heroTargetsFor(frameworks).filter((target) => target.language === "typescript");
  const each = (pick) => targets.map((target) => `${pick(target)} in ${names[target.framework]}`).join(", ");
  const starter = (framework) => STARTERS.find((item) => item.dir === framework);
  return {
    component: `${each((target) => `\`${target.components}/${target.wrapper(component)}\``)} (\`.jsx\` in JavaScript; each a thin wrapper around \`${coreFile(id)}\` beside it, \`.js\` in JavaScript, which holds the markup, the CSS and the film, with \`${KIT}\` for starting and stopping it)`,
    core: `\`${coreFile(id)}\` (\`.js\` in JavaScript)`,
    page: each((target) => `\`${target.page}\``),
    theme: [...new Set(targets.map((target) => `\`${target.theme}\``))].join(" or "),
    globals: [...new Set(frameworks.map((framework) => `\`${starter(framework).globals}\``))].join(" or "),
    button: frameworks.map((framework) => `${starter(framework).button} in ${names[framework]}`).join(", "),
  };
}

/** The NOTICE a project with this template receives: whose the code is, the template terms, where its artwork and fonts come from. */
export function templateNotice(template, fonts, registry) {
  return `NOTICE: what you may do with this project

The code Praxis (praxiflow) generated in this project is yours. Use it for
anything, including commercial and client work. Nobody owes Praxis anything for
it. The landing page below has one limit, and the fonts keep their own licence.

Landing page: ${template.name}
  You may use and change its code and artwork in your own website or a
  client's website. You may not sell or share them as templates or kits, or
  add them to another template library or generator.

Artwork: public/templates-media/${template.id}/
  The film and pictures were made for Praxis from design sources its owner
  licensed.
${fonts.length ? `
Fonts: public/fonts/
${fonts.map((font) => `  ${font.family}: ${registry[font.family].license}, from ${registry[font.family].package}@${registry[font.family].version}`).join("\n")}
  The SIL Open Font License allows bundling and redistribution with any
  software, including commercial software. Each family's licence is in its
  folder (LICENSE.txt).
` : ""}`;
}

/**
 * The font store's expected contents, as { family folder relative to
 * templates/: file names }. A family folder holds exactly the files its
 * templates use; two templates that want different styles of one family would
 * ship each other's files, so that is reported rather than merged.
 * fonts.json's "templates" names the templates a family is stored for before
 * they are ported.
 */
export async function requiredFontFolders() {
  const registry = await loadFontRegistry();
  const folders = new Map();
  const need = (owner, font) => {
    const dir = path.join(FONT_STORE, registry[font.family].slug);
    const files = [...fontFiles(font, registry[font.family]), "LICENSE.txt"].sort();
    const seen = folders.get(dir);
    if (seen && seen.files.join() !== files.join()) {
      throw new Error(`${owner} and ${seen.owner} use different styles of ${font.family}; give both the same "styles"`);
    }
    folders.set(dir, { owner, files });
  };
  const ported = templateIds();
  for (const id of ported) {
    const template = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "template.json"), "utf8"));
    for (const font of templateFonts(template, registry)) need(id, font);
  }
  for (const [family, entry] of Object.entries(registry)) {
    const waiting = entry.templates.find((id) => !ported.includes(id));
    if (waiting) need(waiting, { family });
  }
  return Object.fromEntries([...folders].map(([dir, { files }]) => [dir, files]));
}

/** Font files the store must hold, as paths relative to templates/. */
export async function requiredFontFiles() {
  return Object.entries(await requiredFontFolders())
    .flatMap(([dir, files]) => files.map((file) => path.join(dir, file)));
}

/** Stale or missing outputs, and missing, unused or duplicated fonts. With template ids, only theirs. */
export async function checkDesign(ids = []) {
  const problems = [];
  for (const [relative, expected] of Object.entries(await designOutputs(ids))) {
    const actual = await readFile(path.join(templatesRoot, relative), "utf8").catch(() => undefined);
    if (actual !== expected) problems.push(`${relative} is ${actual === undefined ? "missing" : "stale"} (run node scripts/ui/build-design.mjs)`);
  }
  // Fonts live once in the store; a copy inside a template would ship twice.
  for (const id of namedTemplates(ids)) {
    const copy = path.join(`ui.${id}`, "files", "shared", "public", "fonts");
    if (await access(path.join(templatesRoot, copy)).then(() => true, () => false)) problems.push(`${copy} duplicates ${FONT_STORE}; the manifest copies fonts from there`);
  }
  if (ids.length) return problems;
  const folders = await requiredFontFolders();
  for (const [dir, files] of Object.entries(folders)) {
    const present = await readdir(path.join(templatesRoot, dir)).catch(() => []);
    for (const file of files) if (!present.includes(file)) problems.push(`${path.join(dir, file)} is missing (run node scripts/ui/fetch-fonts.mjs)`);
    for (const file of present) if (!files.includes(file)) problems.push(`${path.join(dir, file)} is not used by any template; delete it`);
  }
  for (const family of await readdir(path.join(templatesRoot, FONT_STORE)).catch(() => [])) {
    if (!(path.join(FONT_STORE, family) in folders)) problems.push(`${path.join(FONT_STORE, family)} is not used by any template; delete it`);
  }
  return problems;
}

/** Writes the files that changed, each in one step, so another command never reads half a manifest. */
export async function writeDesign(ids = []) {
  const outputs = await designOutputs(ids);
  for (const [relative, contents] of Object.entries(outputs)) {
    const file = path.join(templatesRoot, relative);
    if (await readFile(file, "utf8").catch(() => undefined) === contents) continue;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(`${file}.tmp`, contents);
    await rename(`${file}.tmp`, file);
  }
  return Object.keys(outputs).length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`${await writeDesign(process.argv.slice(2))} design files are current.`);
}
