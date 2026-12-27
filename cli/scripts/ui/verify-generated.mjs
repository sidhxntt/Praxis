#!/usr/bin/env node
// Checks that every landing-page template is whole and current: its generated
// files (manifest, pages, wrappers, theme.css, DESIGN.md, NOTICE) match what
// build-design.mjs writes, its JavaScript is the transpile of its TypeScript,
// its media lock and packaged stills match web/public/templates-media/ and stay
// inside their weight budgets, its fonts are self-hosted, and its CSS cannot
// reach the rest of a site. The rules for the CSS are in docs/hero-porting.md.
//
//   node scripts/ui/verify-generated.mjs          every template, the kit and the font store
//   node scripts/ui/verify-generated.mjs omni     one template
import { access, readFile } from "node:fs/promises";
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

async function checkCore(id) {
  const core = await readFile(path.join(templatesRoot, `ui.${id}`, "files", "core-ts", coreFile(id)), "utf8");
  const manifest = JSON.parse(await readFile(path.join(templatesRoot, `ui.${id}`, "manifest.json"), "utf8"));
  const problems = cssProblems(id, cssOf(core));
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
