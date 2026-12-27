// Where a landing-page template's files go in each framework Praxis generates,
// and which templates and frameworks there are. Shared by every script here and
// the tests.
//
// A template's folder, templates/ui.<id>/ (docs/hero-porting.md):
//
//   template.json        name, component, description, traits, theme, frameworks, essentials, design
//   design.md            the prose of its DESIGN.md (not in the npm package)
//   baselines/           screenshots of the finished page, for ui:hero (not in the npm package)
//   files/core-ts/       <id>-core.ts: the page itself, the only code written by hand
//   everything else      written by the scripts: media.lock.json (media.mjs), manifest.json,
//                        files/shared/ and the pages, wrappers and theme.css of each target
//                        (build-design.mjs), the *-js folders (transpile-hero.mjs)
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const templatesRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../templates");
/** The module every core imports (lifecycle, CSS reset, media), stored once and copied beside it. */
export const KIT_ROOT = path.join(templatesRoot, "ui.catalog", "kit");
export const KIT = "template-kit";

/** Every template that has been started: its folder has a template.json. */
export function templateIds() {
  return readdirSync(templatesRoot)
    .filter((name) => name.startsWith("ui.") && existsSync(path.join(templatesRoot, name, "template.json")))
    .map((name) => name.slice(3))
    .sort();
}

/** The templates named on a command line, or all of them. */
export function namedTemplates(names) {
  const all = templateIds();
  for (const name of names) if (!all.includes(name)) throw new Error(`no template "${name}" (templates/ui.${name}/template.json); have ${all.join(", ")}`);
  return names.length ? names : all;
}

export const FRAMEWORK_ORDER = ["next", "vite", "vue", "astro", "angular"];

/**
 * Every target a template can ship. `components` is where the wrapper and the
 * core go, `page` the file that renders the page, `theme` the design tokens,
 * `from` the TypeScript twin a JavaScript target is transpiled from.
 */
export const HERO_TARGETS = [
  { dir: "next-ts", framework: "next", language: "typescript", components: "components", page: "app/page.tsx", theme: "app/theme.css", wrapper: (name) => `${name}.tsx` },
  { dir: "next-js", framework: "next", language: "javascript", components: "components", page: "app/page.jsx", theme: "app/theme.css", wrapper: (name) => `${name}.jsx`, from: "next-ts" },
  { dir: "vite-ts", framework: "vite", language: "typescript", components: "src/components", page: "src/App.tsx", theme: "src/theme.css", wrapper: (name) => `${name}.tsx` },
  { dir: "vite-js", framework: "vite", language: "javascript", components: "src/components", page: "src/App.jsx", theme: "src/theme.css", wrapper: (name) => `${name}.jsx`, from: "vite-ts" },
  { dir: "vue-ts", framework: "vue", language: "typescript", components: "src/components", page: "src/App.vue", theme: "src/theme.css", wrapper: (name) => `${name}.vue` },
  { dir: "vue-js", framework: "vue", language: "javascript", components: "src/components", page: "src/App.vue", theme: "src/theme.css", wrapper: (name) => `${name}.vue`, from: "vue-ts" },
  { dir: "astro-ts", framework: "astro", language: "typescript", components: "src/components", page: "src/pages/index.astro", theme: "src/styles/theme.css", wrapper: (name) => `${name}.astro` },
  { dir: "astro-js", framework: "astro", language: "javascript", components: "src/components", page: "src/pages/index.astro", theme: "src/styles/theme.css", wrapper: (name) => `${name}.astro`, from: "astro-ts" },
  { dir: "angular-ts", framework: "angular", language: "typescript", components: "src/app/components", page: "src/app/app.ts", theme: "src/theme.css", wrapper: (name) => `${kebab(name)}.ts` },
];

/** OraCall → ora-call (Angular file names). */
export function kebab(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/** The frameworks a template ships for, from its template.json, in framework order. */
export function templateFrameworks(template) {
  const declared = template.frameworks ?? FRAMEWORK_ORDER;
  for (const framework of declared) {
    if (!FRAMEWORK_ORDER.includes(framework)) throw new Error(`${template.id}: unknown framework "${framework}" in template.json`);
  }
  return FRAMEWORK_ORDER.filter((framework) => declared.includes(framework));
}

/** The targets for those frameworks. */
export function heroTargetsFor(frameworks) {
  return HERO_TARGETS.filter((target) => frameworks.includes(target.framework));
}

/** The core's file name for a template id. */
export function coreFile(id, language = "typescript") {
  return `${id}-core.${language === "typescript" ? "ts" : "js"}`;
}

/**
 * A Vite plugin for building a template straight from its folder (the
 * previews): the wrapper in files/vite-ts/src/components/ imports ./<id>-core
 * and the core imports ./template-kit, which a generated project gets beside it.
 */
export function heroCoreResolver() {
  return {
    name: "praxis-template-core",
    resolveId(source, importer) {
      if (!importer || !path.relative(templatesRoot, importer).startsWith("ui.")) return null;
      if (source === `./${KIT}`) return path.join(KIT_ROOT, "ts", `${KIT}.ts`);
      const core = /^\.\/([a-z0-9-]+)-core$/.exec(source);
      return core ? path.join(templatesRoot, `ui.${core[1]}`, "files", "core-ts", coreFile(core[1])) : null;
    },
  };
}
