import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UI_STYLE_IDS, uiStyleFrameworks } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { coreFile, hasCore, heroTargetsFor, templateFrameworks } from "../../scripts/ui/hero-targets.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { checkHero, transpile, transpileAstro, transpileVue } from "../../scripts/ui/transpile-hero.mjs";

/*
 * Heroes built on a framework-free core (docs/hero-porting.md): the committed
 * JavaScript is exactly the transpile of the TypeScript, the manifest ships
 * the frameworks template.json declares, and every declared target has its
 * page, wrapper and core. Data-driven: a hero joins these checks by having
 * files/core-ts/, without a change here.
 */
const templates = path.resolve("templates");

describe("hero cores", () => {
  it.each(UI_STYLE_IDS)("%s: committed JavaScript equals the transpile of its TypeScript", async (id) => {
    expect(await checkHero(path.join(templates, `ui.${id}`))).toEqual([]);
  });

  it.each(UI_STYLE_IDS)("%s: the manifest ships the frameworks template.json declares", async (id) => {
    const template = JSON.parse(await readFile(path.join(templates, `ui.${id}`, "template.json"), "utf8"));
    expect(uiStyleFrameworks(id)).toEqual(templateFrameworks(template));
  });

  it.each(UI_STYLE_IDS)("%s: every target it ships for has its page, wrapper and core", async (id) => {
    const root = path.join(templates, `ui.${id}`);
    const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
    const core = hasCore(root);
    for (const target of heroTargetsFor(templateFrameworks(template))) {
      const files = path.join(root, "files", target.dir);
      expect(existsSync(path.join(files, target.page)), `${id} ${target.dir} ${target.page}`).toBe(true);
      expect(existsSync(path.join(files, target.components, target.wrapper(template.component))), `${id} ${target.dir} wrapper`).toBe(true);
      if (core) {
        const coreDir = target.language === "typescript" ? "core-ts" : "core-js";
        expect(existsSync(path.join(root, "files", coreDir, coreFile(id, target.language))), `${id} ${coreDir}`).toBe(true);
      }
    }
    // Only React ships without a core.
    if (!core) expect(templateFrameworks(template)).toEqual(["next", "vite"]);
  });
});

describe("transpile", () => {
  it("removes types and nothing else, the same way every time", () => {
    const source = 'import { a, type B } from "./x";\nexport const f = (b: B): number => a(b) as number;\n';
    expect(transpile(source, "x.ts")).toBe('import { a } from "./x";\nexport const f = (b) => a(b);\n');
    expect(transpile(source, "x.ts")).toBe(transpile(source, "x.ts"));
  });

  it("keeps the imports a Vue template uses and drops lang=\"ts\"", () => {
    const sfc = '<script setup lang="ts">\nimport Child from "./Child.vue";\nconst n: number = 1;\n</script>\n\n<template>\n  <Child :n="n" />\n</template>\n';
    expect(transpileVue(sfc, "A.vue")).toBe('<script setup>\nimport Child from "./Child.vue";\nconst n = 1;\n</script>\n\n<template>\n  <Child :n="n" />\n</template>\n');
  });

  it("transpiles an Astro frontmatter and its scripts", () => {
    const astro = '---\nimport Child from "./Child.astro";\ninterface Props { n?: number }\nconst { n }: Props = Astro.props;\n---\n\n<Child n={n} />\n\n<script>\n  const el = document.querySelector<HTMLElement>("p");\n</script>\n';
    expect(transpileAstro(astro, "A.astro")).toBe('---\nimport Child from "./Child.astro";\nconst { n } = Astro.props;\n---\n\n<Child n={n} />\n\n<script>\n  const el = document.querySelector("p");\n</script>\n');
  });
});
