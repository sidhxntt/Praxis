import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { checkDesign } from "../../scripts/ui/build-design.mjs";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { fluid, loadFontRegistry, parseProps, templateFonts } from "../../scripts/ui/design.mjs";

const templates = path.resolve("templates");
const STARTER_FRAMEWORKS = [
  ["next", "app/theme.css"],
  ["vite", "src/theme.css"],
  ["vue", "src/theme.css"],
  ["astro", "src/styles/theme.css"],
  ["angular", "src/theme.css"],
] as const;
const SPEC_ORDER = ["Overview", "Colors", "Typography", "Layout", "Shapes", "Motion", "Components", "Do's and Don'ts"];
const CONTRAST_PAIRS = ["button-primary", "button-secondary", "button-outline", "card", "section-muted", "caption", "input"];

/** Templates set in the visitor's system typeface on purpose (sphere: Neue Haas Grotesk, else Helvetica), with the names DESIGN.md may give. */
const SYSTEM_FONTS: Record<string, string[]> = {
  sphere: ["Neue Haas Grotesk Display Pro", "Neue Haas Grotesk Text Pro"],
};

type Tree = { [key: string]: Tree | string | number };

/** Parses the YAML front matter the generator writes: nested maps of JSON scalars. */
function frontMatter(markdown: string): Tree {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) throw new Error("no front matter");
  const root: Tree = {};
  const stack: Array<{ indent: number; node: Tree }> = [{ indent: -1, node: root }];
  for (const line of match[1].split("\n")) {
    const parsed = line.match(/^( *)("[^"]+"|[A-Za-z0-9_-]+):(?: (.+))?$/);
    if (!parsed) throw new Error(`not YAML this test understands: ${line}`);
    const indent = parsed[1].length;
    const key = parsed[2].startsWith('"') ? JSON.parse(parsed[2]) : parsed[2];
    while (stack.at(-1)!.indent >= indent) stack.pop();
    const parent = stack.at(-1)!.node;
    if (parsed[3] === undefined) {
      const child: Tree = {};
      parent[key] = child;
      stack.push({ indent, node: child });
    } else {
      parent[key] = parsed[3].startsWith('"') ? JSON.parse(parsed[3]) : Number(parsed[3]);
    }
  }
  return root;
}

function resolve(tree: Tree, reference: string): string | number | Tree | undefined {
  return reference.slice(1, -1).split(".").reduce<Tree | string | number | undefined>(
    (node, key) => (node && typeof node === "object" ? node[key] : undefined),
    tree,
  );
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function expectSystem(markdown: string, theme: string, label: string): Tree {
  const tokens = frontMatter(markdown);
  expect(tokens.version, label).toBe("alpha");
  const colors = tokens.colors as Record<string, string>;
  expect(colors.primary, `${label} primary`).toMatch(/^#[0-9a-f]{6}$/);
  for (const section of ["typography", "rounded", "spacing", "motion", "components"]) {
    expect(tokens[section], `${label} ${section}`).toBeTypeOf("object");
  }
  const components = tokens.components as Record<string, Record<string, string>>;
  for (const [name, component] of Object.entries(components)) {
    for (const value of Object.values(component)) {
      if (value.startsWith("{")) expect(resolve(tokens, value), `${label} ${name} ${value}`).toBeDefined();
    }
  }
  for (const name of CONTRAST_PAIRS) {
    const background = resolve(tokens, components[name].backgroundColor) as string;
    const text = resolve(tokens, components[name].textColor) as string;
    expect(contrast(background, text), `${label} ${name}: ${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
  }
  // The theme carries exactly the tokens the front matter states.
  for (const [name, value] of Object.entries(colors)) {
    expect(theme, `${label} theme --${name}`).toContain(`--${name}: ${value};`);
  }
  for (const [name, value] of Object.entries(tokens.rounded as Record<string, string>)) {
    expect(theme, `${label} theme --radius-${name}`).toContain(`--radius-${name}: ${value};`);
  }
  expect(theme).toContain("@utility type-display {");
  expect(theme).toContain("@media (prefers-reduced-motion: reduce)");
  const headings = [...markdown.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  const known = headings.filter((heading) => SPEC_ORDER.includes(heading));
  expect(known, `${label} sections in DESIGN.md order`).toEqual(SPEC_ORDER);
  expect(headings, label).toContain("Building the rest of the site");
  expect(new Set(headings).size, `${label} duplicate sections`).toBe(headings.length);
  return tokens;
}

describe("design reference", () => {
  it("keeps every generated DESIGN.md, theme.css and NOTICE current, with every font it declares", async () => {
    expect(await checkDesign()).toEqual([]);
  });

  it.each(UI_STYLE_IDS)("gives the %s template a design system page two can be built from", async (id) => {
    const root = path.join(templates, `ui.${id}`);
    const markdown = await readFile(path.join(root, "files/shared/DESIGN.md"), "utf8");
    const core = await readFile(path.join(root, "files/core-ts", `${id}-core.ts`), "utf8");
    const template = JSON.parse(await readFile(path.join(root, "template.json"), "utf8"));
    const registry = await loadFontRegistry();

    for (const [dir, file] of [["next-ts", "app/theme.css"], ["vite-js", "src/theme.css"]]) {
      expectSystem(markdown, await readFile(path.join(root, "files", dir, file), "utf8"), `${id}/${dir}`);
    }
    const tokens = frontMatter(markdown);
    const families = new Set(templateFonts(template, registry).map((font: { family: string }) => font.family));
    const used = new Set(Object.values(tokens.typography as Record<string, Record<string, string>>)
      .map((level) => level.fontFamily).filter((family) => typeof family === "string"));
    if (SYSTEM_FONTS[id]) {
      // The page is set in the visitor's own typeface: nothing is self-hosted, and every role says so.
      expect(families.size, `${id} self-hosts nothing`).toBe(0);
      expect(core, `${id} declares no font file`).not.toContain("@font-face");
      expect(Object.values(template.design.fonts.roles as Record<string, { family?: string }>).filter((role) => role.family), id).toEqual([]);
      expect([...used].sort(), `${id} names only the system typefaces it is allowed`).toEqual(SYSTEM_FONTS[id]);
    } else {
      expect(families.size, `${id} self-hosts its fonts`).toBeGreaterThan(0);
      for (const family of used) expect(families, `${id} self-hosts ${family}`).toContain(family);
    }

    const props: Array<{ name: string; type: string; default?: string; description: string }> = parseProps(core);
    expect(props.map((prop) => prop.name), id).toEqual(expect.arrayContaining(["brand", "cta", "href", "media", "onAction"]));
    expect(props.length, `${id}: few and useful props`).toBeLessThanOrEqual(8);
    expect(props.find((prop) => prop.name === "media")?.default).toBe(`"/templates-media/${id}"`);
    const table = markdown.slice(markdown.indexOf("## Customising the landing page"));
    for (const prop of props) {
      expect(prop.description, `${id} describes ${prop.name}`).not.toBe("");
      expect(table, `${id} documents ${prop.name}`).toContain(`| \`${prop.name}\` |`);
    }
  });

  it.each(STARTER_FRAMEWORKS)("gives the %s starter a real minimal specification", async (framework, themePath) => {
    const root = path.join(templates, "styling.tailwind-shadcn/files", framework);
    const markdown = await readFile(path.join(root, "DESIGN.md"), "utf8");
    const tokens = expectSystem(markdown, await readFile(path.join(root, themePath), "utf8"), framework);
    expect(markdown).toContain(`Framework: \`${framework}\``);
    expect(markdown).not.toMatch(/Customising the landing page|Page reference|Define the product palette/);
    expect(Object.keys(tokens.spacing as Tree)).toEqual(expect.arrayContaining(["xs", "sm", "md", "lg", "xl", "gutter", "section"]));
  });

  it("builds gallery previews and the gallery page without a font CDN", async () => {
    const live = path.join(templates, "ui.catalog/gallery/live/assets");
    for (const file of await readdir(live)) {
      expect(await readFile(path.join(live, file), "utf8"), file).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    }
    for (const file of ["app/layout.tsx", "app/page.tsx", "app/view/page.tsx", "app/globals.css"]) {
      expect(await readFile(path.resolve("gallery-app", file), "utf8"), file).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    }
  });

  it("says where the artwork and the fonts come from wherever they ship", async () => {
    for (const file of [path.resolve("NOTICE"), path.resolve("../NOTICE"), ...UI_STYLE_IDS.map((id) => path.join(templates, `ui.${id}`, "files/shared/NOTICE"))]) {
      const notice = (await readFile(file, "utf8")).replace(/\s+/g, " ");
      expect(notice, file).toContain("made for Praxis from design sources its owner licensed");
      expect(notice, file).not.toMatch(/not confirmed|pending/i);
    }
  });

  it("reads a core's props: types, defaults and the comment on each", () => {
    const source = `export type Props = {
  /** The brand name,
   *  wherever it is text. */
  brand?: string;
  count?: number;
  /** Called with the plan. */
  onAction?: (plan: string) => void;
};
export const DEFAULTS = { brand: "Acme", count: 3 } as const;
`;
    expect(parseProps(source)).toEqual([
      { name: "brand", type: "string", default: '"Acme"', description: "The brand name, wherever it is text." },
      { name: "count", type: "number", default: "3", description: "" },
      { name: "onAction", type: "(plan: string) => void", default: undefined, description: "Called with the plan." },
    ]);
  });

  it("makes fluid sizes that hit the phone size at 390px and the desktop size at 1440px", () => {
    expect(fluid(15)).toBe("15px");
    const value = fluid([16, 44]);
    const [, min, intercept, vw, max] = value.match(/^clamp\((\d+)px, ([\d.]+)px \+ ([\d.]+)vw, (\d+)px\)$/)!.map(Number);
    expect([min, max]).toEqual([16, 44]);
    expect(intercept + (vw * 390) / 100).toBeCloseTo(16, 1);
    expect(intercept + (vw * 1440) / 100).toBeCloseTo(44, 1);
  });
});
