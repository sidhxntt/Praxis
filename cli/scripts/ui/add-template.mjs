#!/usr/bin/env node
// Turns one website-hero brief (the text that comes with a hero: steps, picture
// list, the ```tsx component```, then "The full brief of this design") into a
// UI template module at templates/ui.<id>.
//
// The component is copied byte for byte. TypeScript projects get it as-is;
// JavaScript projects get the same file with only its type annotations removed.
// Pictures are listed in template.json; `npm run ui:images` downloads them.
// The design tokens live in template.json ("design"); DESIGN.md and theme.css
// are built from them and the brief by build-design.mjs, the fonts are
// self-hosted by fetch-fonts.mjs.
//
//   node scripts/ui/add-template.mjs path/to/brief.txt --id ora
//   node scripts/ui/add-template.mjs --sync     rebuild every template from its brief
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parseBrief } from "./brief.mjs";
import { heroManifest, loadFontRegistry, templateFonts } from "./design.mjs";
import { hasCore, templateFrameworks } from "./hero-targets.mjs";

const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const templatesRoot = path.join(cliRoot, "templates");

export { parseBrief };

export function stripTypes(source, fileName) {
  const output = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      removeComments: false,
      verbatimModuleSyntax: false,
    },
  }).outputText;
  return output.replace(/\n\/\/# sourceMappingURL=.*$/, "");
}

const TARGETS = [
  { dir: "next-ts", framework: "next", language: "typescript", component: "components", page: "app/page.tsx", from: "../components" },
  { dir: "next-js", framework: "next", language: "javascript", component: "components", page: "app/page.jsx", from: "../components" },
  { dir: "vite-ts", framework: "vite", language: "typescript", component: "src/components", page: "src/App.tsx", from: "./components" },
  { dir: "vite-js", framework: "vite", language: "javascript", component: "src/components", page: "src/App.jsx", from: "./components" },
];

export async function writeTemplate({ id, brief, description, traits, theme }) {
  const parsed = parseBrief(brief);
  const root = path.join(templatesRoot, `ui.${id}`);
  // A hero built on a core (files/core-ts/) keeps its own files: the brief is
  // its design reference, not its source (see docs/hero-porting.md).
  const core = hasCore(root);
  const targets = core ? [] : TARGETS;
  if (!core) {
    await rm(path.join(root, "files", "next-ts"), { recursive: true, force: true });
    await rm(path.join(root, "files", "next-js"), { recursive: true, force: true });
    await rm(path.join(root, "files", "vite-ts"), { recursive: true, force: true });
    await rm(path.join(root, "files", "vite-js"), { recursive: true, force: true });
  }
  const js = stripTypes(parsed.source, `${parsed.component}.tsx`);

  for (const target of targets) {
    const ext = target.language === "typescript" ? "tsx" : "jsx";
    const componentFile = path.join(root, "files", target.dir, target.component, `${parsed.component}.${ext}`);
    await write(componentFile, target.language === "typescript" ? parsed.source : js);
    const page = target.framework === "next"
      ? `import ${parsed.component} from "${target.from}/${parsed.component}";\n\nexport default function Home() {\n  return <${parsed.component} />;\n}\n`
      : `import ${parsed.component} from "${target.from}/${parsed.component}";\n\nexport default function App() {\n  return <${parsed.component} />;\n}\n`;
    await write(path.join(root, "files", target.dir, target.page), page);
  }

  await write(path.join(root, "brief.txt"), brief);
  let existing = {};
  try { existing = JSON.parse(await readFile(path.join(root, "template.json"), "utf8")); } catch { /* a new template */ }
  // A new template has no design tokens yet, so no fonts; build-design.mjs
  // rewrites the manifest with them once template.json has its "design".
  const registry = await loadFontRegistry();
  const fonts = existing.design ? templateFonts({ id, ...existing }, registry) : [];
  const manifestOptions = { frameworks: templateFrameworks({ id, ...existing }), core };
  await write(path.join(root, "manifest.json"), `${JSON.stringify(heroManifest(id, fonts, registry, manifestOptions), null, 2)}\n`);
  await write(path.join(root, "template.json"), `${JSON.stringify({
    id,
    name: parsed.name,
    component: parsed.component,
    ...(existing.frameworks ? { frameworks: existing.frameworks } : {}),
    description,
    traits,
    theme,
    images: parsed.images,
    ...(existing.design ? { design: existing.design } : {}),
  }, null, 2)}\n`);
  return parsed;
}

/** Rebuilds every template's component files from its brief, keeping its metadata. */
export async function syncTemplates() {
  const ids = [];
  for (const name of (await readdir(templatesRoot)).sort()) {
    if (!name.startsWith("ui.") || name === "ui.catalog") continue;
    const root = path.join(templatesRoot, name);
    const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
    await writeTemplate({
      id: name.slice(3),
      brief: await readFile(path.join(root, "brief.txt"), "utf8"),
      description: template.description,
      traits: template.traits,
      theme: template.theme,
    });
    ids.push(name.slice(3));
  }
  return ids;
}

async function write(file, contents) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, contents);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--sync") {
    const ids = await syncTemplates();
    const { writeDesign } = await import("./build-design.mjs");
    await writeDesign();
    console.log(`${ids.length} UI templates rebuilt from their briefs, with their DESIGN.md and theme.css.`);
    process.exit(0);
  }
  const [file, ...rest] = process.argv.slice(2);
  const option = (name) => {
    const index = rest.indexOf(`--${name}`);
    return index >= 0 ? rest[index + 1] : undefined;
  };
  const id = option("id");
  if (!file || !id) {
    console.error("usage: add-template.mjs <brief.txt> --id <id> [--description text] [--traits a,b,c] [--theme light|dark|mixed]");
    process.exit(1);
  }
  const brief = await readFile(file, "utf8");
  const parsed = await writeTemplate({
    id,
    brief,
    description: option("description") ?? "",
    traits: (option("traits") ?? "").split(",").filter(Boolean),
    theme: option("theme") ?? "light",
  });
  console.log(`ui.${id}: ${parsed.name} (${parsed.component}), ${parsed.images.length} picture(s)`);
  console.log(`Add "${id}" to UI_STYLE_IDS and STYLE_DETAILS in src/ui/catalog.ts and its tokens to template.json ("design"),`);
  console.log("then run ui:images, scripts/ui/fetch-fonts.mjs, scripts/ui/build-design.mjs, ui:previews and ui:gallery.");
}
