#!/usr/bin/env node
// Checks that every landing-page template is whole and current: its generated
// files (manifest, pages, wrappers, theme.css, DESIGN.md, NOTICE) match what
// build-design.mjs writes, its JavaScript is the transpile of its TypeScript,
// its media lock and packaged stills match web/public/templates-media/ and stay
// inside their weight budgets, its fonts are self-hosted, its CSS cannot
// reach the rest of a site, and no class of its is a Tailwind utility. The rules for the CSS are in docs/hero-porting.md.
//
//   node scripts/ui/verify-generated.mjs          every template, the kit and the font store
//   node scripts/ui/verify-generated.mjs omni     one template
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkDesign } from "./build-design.mjs";
import { FONT_STORE } from "./design.mjs";
import { coreFile, namedTemplates, templatesRoot } from "./hero-targets.mjs";
import { checkMedia } from "./media.mjs";
import { checkHero, transpileKit } from "./transpile-hero.mjs";

/** The core's stylesheet: the template literal assigned to `const CSS`. */
export function cssOf(source) {
  return source.match(/\nconst CSS = `([\s\S]*?)`;\n/)?.[1];
}

/** Selectors and at-rules at the top level of a stylesheet, comments removed. */
function topLevel(css) {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const heads = [];
  let depth = 0;
  let head = "";
  for (const character of plain) {
    if (character === "{") {
      if (depth === 0) heads.push(head.trim().replace(/\s+/g, " "));
      depth += 1;
      head = "";
    } else if (character === "}") {
      depth -= 1;
      head = "";
    } else if (character === ";" && depth === 0) head = "";
    else head += character;
  }
  return heads;
}

/** Ways a template's CSS could touch the site around it, or load something from elsewhere. */
export function cssProblems(id, css) {
  if (!css) return [`ui.${id}: the core has no "const CSS = \`…\`;"`];
  const problems = [];
  for (const head of topLevel(css)) {
    if (head === `[data-template="${id}"]` || head.startsWith("@font-face")) continue;
    if (/^@(-webkit-)?(keyframes|property) /.test(head)) {
      if (!new RegExp(`^@\\S+ (--)?${id}-`).test(head)) problems.push(`ui.${id}: name "${head}" ${id}-…; keyframes and properties are global`);
      continue;
    }
    problems.push(`ui.${id}: "${head}" is outside [data-template="${id}"] { … }; nothing may style the rest of the site`);
  }
  if (/(^|[\s,{>+~])(html|body|:root)(?=[\s,.{:[>])/m.test(css.replace(/\/\*[\s\S]*?\*\//g, ""))) problems.push(`ui.${id}: the CSS names html, body or :root; use the root element (&)`);
  if (/https?:\/\//.test(css)) problems.push(`ui.${id}: the CSS loads something from another server`);
  return problems;
}

/** The class names a core uses: in its CSS, its markup and its scripts. */
function classNames(core) {
  const names = new Set();
  const css = (cssOf(core) ?? "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\([^)]*\)|"[^"]*"/g, "");
  for (const [, name] of css.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)) names.add(name);
  const lists = [
    ...[...core.matchAll(/\bclass="((?:\$\{[^}]*\}|[^"])*)"/g)].map((match) => match[1].replace(/\$\{[^}]*\}/g, " ")),
    ...[...core.matchAll(/classList\.\w+\(([^)]*)\)|className\s*=\s*("[^"]*")/g)].flatMap((match) => [...(match[1] ?? match[2]).matchAll(/"([^"]*)"/g)].map((text) => text[1])),
  ];
  for (const name of lists.join(" ").split(/\s+/)) if (/^-?[A-Za-z_][\w-]*$/.test(name)) names.add(name);
  return [...names];
}

let tailwind;
/** The Tailwind a generated project runs, asked which of these names are its utilities. */
async function utilities(names) {
  tailwind ??= (async () => {
    const { __unstable__loadDesignSystem: load } = await import("tailwindcss");
    const root = path.dirname(createRequire(import.meta.url).resolve("tailwindcss/package.json"));
    return load('@import "tailwindcss";', {
      base: root,
      loadStylesheet: async () => ({ path: root, base: root, content: await readFile(path.join(root, "index.css"), "utf8") }),
    });
  })();
  const css = (await tailwind).candidatesToCss(names);
  return names.filter((_, index) => css[index]);
}

/**
 * A project's Tailwind reads the core as source, so a class of the page that
 * is also a utility ("grid", "ring", "container") gets that utility's styles there.
 */
export async function classProblems(id, core) {
  return (await utilities(classNames(core))).map((name) =>
    `ui.${id}: class "${name}" is a Tailwind utility, which would style it in every project; rename it in the core with its CSS`);
}

/** A family's latin rule must come after its latin-ext rule: both ranges hold the space, and the last one wins. */
export function fontProblems(id, css) {
  const files = [...css.matchAll(/url\("[^"]*\/([^/"]+\.woff2)"\)/g)].map((match) => match[1]);
  return files.filter((file, index) => file.includes("-latin-") && !file.includes("-latin-ext-") && files.indexOf(file.replace("-latin-", "-latin-ext-")) > index)
    .map((file) => `ui.${id}: ${file} must be declared after its latin-ext file, or every space comes from that one`);
}

async function checkCore(id) {
  const core = await readFile(path.join(templatesRoot, `ui.${id}`, "files", "core-ts", coreFile(id)), "utf8");
  const manifest = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "manifest.json"), "utf8"));
  const problems = [...cssProblems(id, cssOf(core)), ...await classProblems(id, core), ...fontProblems(id, core)];
  for (const [, family, file] of core.matchAll(/url\("\/fonts\/([^/"]+)\/([^"]+)"\)/g)) {
    // /fonts/<family>/<file> comes from the shared store, through a font overlay in the manifest.
    if (!await access(path.join(templatesRoot, FONT_STORE, family, file)).then(() => true, () => false)) problems.push(`ui.${id} declares /fonts/${family}/${file}, which the font store does not have`);
    if (!manifest.overlays.some((overlay) => overlay.source === `../${FONT_STORE}/${family}`)) problems.push(`ui.${id} declares /fonts/${family}/${file}, but template.json does not list the family`);
  }
  // Work outside the root must end with the stage (docs/hero-porting.md, "The core").
  for (const [call, instead] of [["addEventListener(", "stage.on"], ["requestAnimationFrame(", "stage.frame"], ["setTimeout(", "stage.later"], ["setInterval(", "stage.later"], ["requestIdleCallback(", "stage.idle"]]) {
    if (new RegExp(`(?<![\\w])${call.replace("(", "\\(")}`).test(core)) problems.push(`ui.${id}: the core calls ${call}); use ${instead}, which destroy undoes`);
  }
  if (/document\.(querySelector|getElementById|body|documentElement)\b/.test(core)) problems.push(`ui.${id}: the core reaches into the document; stay inside stage.root`);
  return problems;
}

/** Every problem with the named templates (all of them, the kit and the fonts when none is named). */
export async function verifyTemplates(ids = []) {
  const names = namedTemplates(ids);
  const problems = ids.length ? [] : await transpileKit({ check: true });
  for (const id of names) {
    problems.push(...await checkHero(path.join(templatesRoot, `ui.${id}`)), ...await checkMedia(id), ...await checkCore(id));
  }
  problems.push(...await checkDesign(ids));
  return { problems, names };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, names } = await verifyTemplates(process.argv.slice(2));
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`${names.join(", ")}: pages, wrappers, media, fonts and design references are current.`);
  }
}
