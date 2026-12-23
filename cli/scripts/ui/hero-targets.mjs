// Where a hero's files go in each framework Praxis generates, and which
// frameworks a hero ships for. Shared by build-design.mjs (manifest, theme.css,
// DESIGN.md), transpile-hero.mjs, verify-generated.mjs, the previews and the
// tests, so porting a hero to another framework never changes them.
//
// A hero's folder, templates/ui.<id>/:
//
//   template.json        "frameworks": the frameworks it ships for (absent: next, vite)
//   manifest.json        written by build-design.mjs from template.json
//   files/shared/        DESIGN.md, NOTICE, public/ pictures
//   files/core-ts/       <id>-core.ts: the framework-free hero (markup, CSS, scene, events)
//   files/core-js/       <id>-core.js: transpiled from core-ts (transpile-hero.mjs)
//   files/<target>/      the page and the thin wrapper for one framework and language;
//                        *-js targets are transpiled from their *-ts twin
//
// A hero without files/core-ts/ is a React-only hero: its component is the
// brief's own ```tsx block, byte for byte.
import { existsSync } from "node:fs";
import path from "node:path";

export const FRAMEWORK_ORDER = ["next", "vite", "vue", "astro", "angular"];
export const DEFAULT_FRAMEWORKS = ["next", "vite"];

/**
 * Every target a hero can ship. `components` is where the wrapper and the
 * core go, `page` the file that renders the hero, `theme` the design tokens,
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

/** The frameworks a hero ships for, from its template.json, in framework order. */
export function templateFrameworks(template) {
  const declared = template.frameworks ?? DEFAULT_FRAMEWORKS;
  for (const framework of declared) {
    if (!FRAMEWORK_ORDER.includes(framework)) throw new Error(`${template.id}: unknown framework "${framework}" in template.json`);
  }
  return FRAMEWORK_ORDER.filter((framework) => declared.includes(framework));
}

/** The targets for those frameworks. */
export function heroTargetsFor(frameworks) {
  return HERO_TARGETS.filter((target) => frameworks.includes(target.framework));
}

/** Whether a hero is built on a framework-free core (files/core-ts/). */
export function hasCore(heroRoot) {
  return existsSync(path.join(heroRoot, "files", "core-ts"));
}

/** The core's file name for a hero id. */
export function coreFile(id, language = "typescript") {
  return `${id}-core.${language === "typescript" ? "ts" : "js"}`;
}

/**
 * A Vite plugin for building a hero straight from its template folder (the
 * gallery previews): the wrapper in files/vite-ts/src/components/ imports
 * ./<id>-core, which a generated project gets from files/core-ts/.
 */
export function heroCoreResolver(templatesRoot) {
  return {
    name: "praxis-hero-core",
    resolveId(source, importer) {
      const match = /^\.\/([a-z0-9-]+-core)$/.exec(source);
      if (!match || !importer) return null;
      const relative = path.relative(templatesRoot, importer).split(path.sep);
      if (!relative[0]?.startsWith("ui.") || relative[1] !== "files") return null;
      const candidate = path.join(templatesRoot, relative[0], "files", "core-ts", `${match[1]}.ts`);
      return existsSync(candidate) ? candidate : null;
    },
  };
}
