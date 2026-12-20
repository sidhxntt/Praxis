#!/usr/bin/env node
// Writes the design reference of every frontend Praxis generates:
//
// - each hero (templates/ui.<id>): files/shared/DESIGN.md, and theme.css for
//   Next.js (app/theme.css) and Vite (src/theme.css), from the tokens in its
//   template.json, its brief's prose and its component's props;
// - the plain starter (templates/styling.tailwind-shadcn): DESIGN.md and
//   theme.css for each of the five frameworks, from scripts/ui/starter-design.json.
//
// The fonts themselves come from fetch-fonts.mjs. `npm run ui:verify` checks
// that every file here is current.
//
//   node scripts/ui/build-design.mjs
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseBrief } from "./brief.mjs";
import {
  designMarkdown,
  fontFiles,
  loadFontRegistry,
  parseProps,
  templateFonts,
  templatesRoot,
  themeCss,
  usageExamples,
} from "./design.mjs";

const scriptRoot = path.dirname(fileURLToPath(import.meta.url));

const HERO_THEMES = [
  ["next-ts", "app/theme.css"],
  ["next-js", "app/theme.css"],
  ["vite-ts", "src/theme.css"],
  ["vite-js", "src/theme.css"],
];

const STARTERS = [
  { dir: "next", name: "Next.js", theme: "app/theme.css", globals: "app/globals.css", button: "`components/ui/button.tsx` (`.jsx` in JavaScript)" },
  { dir: "vite", name: "Vite", theme: "src/theme.css", globals: "src/index.css", button: "`src/components/ui/button.tsx` (`.jsx` in JavaScript)" },
  { dir: "vue", name: "Vue", theme: "src/theme.css", globals: "src/index.css", button: "`src/components/ui/Button.vue`" },
  { dir: "astro", name: "Astro", theme: "src/styles/theme.css", globals: "src/styles/global.css", button: "`src/components/ui/Button.astro`" },
  { dir: "angular", name: "Angular", theme: "src/theme.css", globals: "src/styles.css", button: "`src/app/components/ui/button.ts`" },
];

/** Every generated design file, as { path relative to templates/: contents }. */
export async function designOutputs() {
  const registry = await loadFontRegistry();
  const outputs = {};
  for (const name of (await readdir(templatesRoot)).sort()) {
    if (!name.startsWith("ui.") || name === "ui.catalog") continue;
    Object.assign(outputs, await heroOutputs(name, registry));
  }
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

async function heroOutputs(name, registry) {
  const root = path.join(templatesRoot, name);
  const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
  if (!template.design) throw new Error(`${name}/template.json has no "design" tokens`);
  const brief = parseBrief(await readFile(path.join(root, "brief.txt"), "utf8"));
  const fonts = templateFonts(template, registry);
  const outputs = {};
  const theme = themeCss({ title: template.name, design: template.design, registry, fonts });
  for (const [dir, file] of HERO_THEMES) outputs[path.join(name, "files", dir, file)] = theme;
  if (template.images.length) outputs[path.join(name, "files", "shared", "NOTICE")] = heroNotice(template, fonts, registry);
  const component = brief.component;
  outputs[path.join(name, "files", "shared", "DESIGN.md")] = designMarkdown({
    template,
    design: template.design,
    registry,
    prose: brief.design,
    props: parseProps(brief.source, `${component}.tsx`),
    usage: usageExamples(brief.source, component),
    paths: {
      component: `\`components/${component}.tsx\` (\`src/components/\` in Vite, \`.jsx\` in JavaScript)`,
      page: "`app/page.tsx` in Next.js, `src/App.tsx` in Vite",
      theme: "`app/theme.css` (Next.js) or `src/theme.css` (Vite)",
      globals: "`app/globals.css` or `src/index.css`",
      button: "`components/ui/button.tsx`",
      pictures: template.images.length > 0,
    },
  });
  return outputs;
}

/** The NOTICE a project with this hero's pictures receives: where the pictures
 * come from, and that their licence is not yet confirmed. */
export function heroNotice(template, fonts, registry) {
  const hosts = [...new Set(template.images.map((image) => new URL(image.url).host))];
  return `NOTICE: third-party material in this project

The ${template.name} landing-page hero was added by Praxis (praxiflow). Praxis's own
code is MIT licensed; the material below is not covered by that licence.

Pictures: public/design/websites/
  Source and credit: ${hosts.join(", ")}
${template.images.map((image) => `    ${image.path}`).join("\n")}

  LICENCE NOT CONFIRMED. The terms under which these pictures may be
  redistributed with Praxis and used in your project, including commercial
  use, have not been confirmed; the check with the owner is pending. Treat
  them as placeholders and replace them with pictures you have the rights to
  before you publish this site.

Fonts: public/fonts/
${fonts.map((font) => `  ${font.family}: ${registry[font.family].license}, from ${registry[font.family].package}@${registry[font.family].version}`).join("\n")}
  The SIL Open Font License allows bundling and redistribution with any
  software, including commercial software. Each family's licence is in its
  folder (LICENSE.txt).
`;
}

/** Font files each hero must carry, as paths relative to templates/. */
export async function requiredFontFiles() {
  const registry = await loadFontRegistry();
  const files = [];
  for (const name of (await readdir(templatesRoot)).sort()) {
    if (!name.startsWith("ui.") || name === "ui.catalog") continue;
    const template = JSON.parse(await readFile(path.join(templatesRoot, name, "template.json"), "utf8"));
    for (const font of templateFonts(template, registry)) {
      const dir = path.join(name, "files", "shared", "public", "fonts", registry[font.family].slug);
      files.push(...fontFiles(font, registry[font.family]).map((file) => path.join(dir, file)), path.join(dir, "LICENSE.txt"));
    }
  }
  return files;
}

/** Problems with the generated design files: stale or missing outputs, missing fonts. */
export async function checkDesign() {
  const problems = [];
  for (const [relative, expected] of Object.entries(await designOutputs())) {
    let actual;
    try { actual = await readFile(path.join(templatesRoot, relative), "utf8"); } catch { actual = undefined; }
    if (actual !== expected) problems.push(`${relative} is ${actual === undefined ? "missing" : "stale"} (run node scripts/ui/build-design.mjs)`);
  }
  for (const relative of await requiredFontFiles()) {
    try { await access(path.join(templatesRoot, relative)); } catch { problems.push(`${relative} is missing (run node scripts/ui/fetch-fonts.mjs)`); }
  }
  return problems;
}

export async function writeDesign() {
  const outputs = await designOutputs();
  for (const [relative, contents] of Object.entries(outputs)) {
    const file = path.join(templatesRoot, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, contents);
  }
  return Object.keys(outputs).length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`${await writeDesign()} design files written.`);
}
