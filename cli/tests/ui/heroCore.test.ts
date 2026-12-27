import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UI_STYLE_IDS, uiStyleFrameworks } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { coreFile, heroTargetsFor, templateFrameworks } from "../../scripts/ui/hero-targets.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { checkHero, transpile, transpileAstro, transpileKit, transpileVue } from "../../scripts/ui/transpile-hero.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { cssProblems, verifyTemplates } from "../../scripts/ui/verify-generated.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { pageStates, scopeCss, scopeSelector } from "../../scripts/ui/scaffold.mjs";

/*
 * The landing-page templates' folders (docs/hero-porting.md): the committed
 * JavaScript is exactly the transpile of the TypeScript, every other generated
 * file is current, the manifest ships the frameworks template.json declares,
 * and every declared target has its page, wrapper and core. Data-driven: a
 * template joins these checks by having a folder, without a change here.
 */
const templates = path.resolve("templates");

describe("landing-page templates", () => {
  it.each(UI_STYLE_IDS)("%s: committed JavaScript equals the transpile of its TypeScript", async (id) => {
    expect(await checkHero(path.join(templates, `ui.${id}`))).toEqual([]);
  });

  it.each(UI_STYLE_IDS)("%s: generated files, media lock, weight budgets, fonts and CSS scope hold", async (id) => {
    expect((await verifyTemplates([id])).problems).toEqual([]);
  });

  it("the kit's JavaScript equals the transpile of its TypeScript", async () => {
    expect(await transpileKit({ check: true })).toEqual([]);
  });

  it.each(UI_STYLE_IDS)("%s: the manifest ships the frameworks template.json declares", async (id) => {
    const template = JSON.parse(await readFile(path.join(templates, `ui.${id}`, "template.json"), "utf8"));
    expect(uiStyleFrameworks(id)).toEqual(templateFrameworks(template));
  });

  it.each(UI_STYLE_IDS)("%s: every target it ships for has its page, wrapper and core", async (id) => {
    const root = path.join(templates, `ui.${id}`);
    const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
    for (const target of heroTargetsFor(templateFrameworks(template))) {
      const files = path.join(root, "files", target.dir);
      expect(existsSync(path.join(files, target.page)), `${id} ${target.dir} ${target.page}`).toBe(true);
      expect(existsSync(path.join(files, target.components, target.wrapper(template.component))), `${id} ${target.dir} wrapper`).toBe(true);
      const coreDir = target.language === "typescript" ? "core-ts" : "core-js";
      expect(existsSync(path.join(root, "files", coreDir, coreFile(id, target.language))), `${id} ${coreDir}`).toBe(true);
    }
  });
});

describe("a template's CSS", () => {
  it("moves the page's html, body and state classes to the root element", () => {
    for (const [selector, scoped] of [
      [":root", "&"], ["body", "&"], ["html", "&"], [".hero", ".hero"], ["*::before", "*::before"],
      ["body:not(.past) .bar", "&:not(.past) .bar"], [".past .bar", "&.past .bar"], [".fx.pin .hero::after", "&.fx.pin .hero::after"],
      ["html.fx .a", "&.fx .a"], [".fx body", "&.fx"], [".fx .past .a", "&.fx.past .a"], [".fxtra .a", ".fxtra .a"], [".wall .past", ".wall .past"], [".js body:not(.past) .a", "&.js:not(.past) .a"],
    ]) expect(scopeSelector(selector), selector).toBe(scoped);
  });

  it("finds the state classes a page's own scripts set", () => {
    expect(pageStates('root.classList.toggle("night", dark); document.body.classList.contains("past"); card.classList.add("seen")')).toEqual(["fx", "pin", "past", "js", "night"]);
    expect(scopeSelector(".night .bar", ["night"])).toBe("&.night .bar");
  });

  it("scopes a whole stylesheet: names prefixed, fonts dropped, media queries kept", () => {
    const { css, globals } = scopeCss("page", `
@font-face { font-family: "X"; src: url(x.woff2); }
@property --turn { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
/* note */ .a, .fx .b:is(h1, h2) { animation: rise 1s, spin 2s; rotate: var(--turn); }
@keyframes rise { from { opacity: 0; } }
@media (max-width: 700px) { body { color: red; } }`);
    expect(globals.join("")).toBe('@property --page-turn { syntax: "<angle>"; inherits: false; initial-value: 0deg; }@keyframes page-rise { from { opacity: 0; } }');
    expect(css).toContain("/* note */ .a, &.fx .b:is(h1, h2) { animation: page-rise 1s, spin 2s; rotate: var(--page-turn); }");
    expect(css).toMatch(/@media \(max-width: 700px\) \{ & \{ color: red; \}\s*\}/);
    expect(css).not.toContain("font-face");
    expect(cssProblems("page", `${globals.join("\n")}\n[data-template="page"] {${css}}`)).toEqual([]);
  });

  it("is refused when it can reach the rest of the site", () => {
    const refused = (css: string) => cssProblems("page", css).join();
    expect(refused(".a { color: red; }")).toContain('".a" is outside');
    expect(refused("@keyframes rise { }")).toContain("page-");
    expect(refused('[data-template="page"] { body { margin: 0; } }')).toContain("html, body or :root");
    expect(refused('[data-template="page"] { .a { background: url(https://example.com/a.png); } }')).toContain("another server");
    expect(refused("")).toContain("const CSS");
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
