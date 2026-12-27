import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { UI_STYLE_IDS, uiStyleFrameworks } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { compare, toBaseline } from "../../scripts/ui/hero.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { coreFile, heroTargetsFor, templateFrameworks } from "../../scripts/ui/hero-targets.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { checkHero, transpile, transpileAstro, transpileKit, transpileVue } from "../../scripts/ui/transpile-hero.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { classProblems, cssProblems, fontProblems, verifyTemplates } from "../../scripts/ui/verify-generated.mjs";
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

describe("a template's class names", () => {
  const core = (css: string, rest = "") => `\nconst CSS = \`${css}\`;\n${rest}`;

  it("are refused when Tailwind has a utility of that name, wherever the core uses it", async () => {
    const problems: string[] = await classProblems("page", core('[data-template="page"] { .grid { gap: 2px; } .plan .ring::after, &.hidden { top: .5em; } }',
      '`<i class="card ${on ? "a" : ""} container"></i>`; node.classList.toggle("blur", on); node.className = "fixed note";'));
    expect(problems).toHaveLength(6);
    for (const name of ["grid", "ring", "hidden", "container", "blur", "fixed"]) expect(problems.join("\n")).toContain(`class "${name}" is a Tailwind utility`);
  });

  it("are accepted when they are the page's own", async () => {
    expect(await classProblems("page", core('[data-template="page"] { .hero, .rings, .plan-grid { transition: opacity .3s; background: url("a.fixed"); } }', '`<i class="hero"></i>`;'))).toEqual([]);
  });
});

describe("a template's fonts", () => {
  const face = (subset: string) => `@font-face{font-family:"X";src:url("/fonts/x/x-${subset}-wght-normal.woff2") format("woff2");unicode-range:U+20}`;

  it("take the space from the latin file: both ranges hold it and the last rule wins", async () => {
    expect(fontProblems("page", `${face("latin-ext")}\n${face("latin")}`)).toEqual([]);
    expect(fontProblems("page", `${face("latin")}\n${face("latin-ext")}`).join()).toContain("x-latin-wght-normal.woff2 must be declared after its latin-ext file");
    for (const id of UI_STYLE_IDS) {
      expect(fontProblems(id, await readFile(path.join(templates, `ui.${id}`, "files/next-ts/app/theme.css"), "utf8")), id).toEqual([]);
    }
  });
});

describe("a baseline", () => {
  it("is stored so that its compression never counts as a difference", async () => {
    // One-pixel red and cyan stripes: what lossy WebP, at half the colour resolution, turns grey.
    const size = 64;
    const pixels = Buffer.alloc(size * size * 3);
    for (let index = 0; index < size * size; index += 1) pixels.set(index % 2 ? [255, 0, 0] : [0, 255, 255], index * 3);
    const png = await sharp(pixels, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
    expect((await compare(png, await sharp(png).webp({ quality: 96 }).toBuffer())).ratio).toBeGreaterThan(0.01);
    expect((await compare(png, await toBaseline(png))).ratio).toBeLessThanOrEqual(0.0002);
  });

  it.each(UI_STYLE_IDS)("%s: every stop is a whole pixel", async (id) => {
    const stops: Record<string, Record<string, number>> = JSON.parse(await readFile(path.join(templates, `ui.${id}`, "baselines/stops.json"), "utf8"));
    expect(Object.values(stops).flatMap(Object.values).filter((position) => !Number.isInteger(position))).toEqual([]);
  });
});

describe("the wrappers", () => {
  it("start the page in React before the browser paints it, so nobody sees the still layout jump", async () => {
    for (const id of UI_STYLE_IDS) {
      const { component } = JSON.parse(await readFile(path.join(templates, `ui.${id}`, "template.json"), "utf8"));
      for (const file of [`next-ts/components/${component}.tsx`, `vite-ts/src/components/${component}.tsx`]) {
        const wrapper = await readFile(path.join(templates, `ui.${id}`, "files", file), "utf8");
        expect(wrapper, file).toContain("useLayoutEffect(() => {\n    const mounted = mount(");
        expect(wrapper, file).not.toContain("useEffect(");
      }
    }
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
