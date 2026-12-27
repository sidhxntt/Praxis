import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import { resolveModules } from "../../src/config/resolver";
import { LegacyPraxisConfig, quickConfig } from "../../src/config/schema";
import { UI_STYLE_IDS } from "../../src/ui/catalog";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

async function scaffold(config: LegacyPraxisConfig): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-ui-compose-"));
  roots.push(root);
  const destination = path.join(root, config.name);
  await composeProject(config, resolveModules(config), {
    templatesRoot: path.resolve("templates"),
    destination,
  });
  return destination;
}

describe("selected UI composition", () => {
  it("replaces a frontend-only starter with the template exactly as its folder ships it, with its core, kit, stills and design system", async () => {
    const config = quickConfig("stillform");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style: "omni" };

    const destination = await scaffold(config);
    const read = (file: string) => readFile(path.join(destination, file), "utf8");
    const template = (file: string) => readFile(path.resolve("templates", file), "utf8");

    expect(await read("app/page.tsx")).toContain('import Omni from "../components/Omni";');
    expect(await read("components/Omni.tsx")).toBe(await template("ui.omni/files/next-ts/components/Omni.tsx"));
    expect(await read("components/omni-core.ts")).toBe(await template("ui.omni/files/core-ts/omni-core.ts"));
    expect(await read("components/template-kit.ts")).toBe(await template("ui.catalog/kit/ts/template-kit.ts"));
    expect(await read("media.lock.json")).toBe(await template("ui.omni/media.lock.json"));
    expect(await read("scripts/fetch-media.mjs")).toBe(await template("ui.catalog/media/scripts/fetch-media.mjs"));
    expect((await readFile(path.join(destination, "public/templates-media/omni/eye-start-800.webp"))).length).toBeGreaterThan(100_000);
    const design = await read("DESIGN.md");
    expect(design).toMatch(/^---\nversion: "alpha"\nname: "Omni Vision"\n/);
    expect(design).toContain("\n# Omni Vision · landing page for image recognition\n");
    expect(design).toContain("A single furry blue eye that looks around");
    expect(design).toContain("## Customising the landing page");
    expect(design).toContain("## Page reference");
    expect(await read("app/theme.css")).toContain("--primary: #003593;");
    expect(await read("app/globals.css")).toContain('@import "./theme.css";');
    expect(await read("NOTICE")).toContain("made for Praxis from design sources its owner");
    expect(await read("public/fonts/afacad/LICENSE.txt")).toContain("Open Font License");
    expect(await read("README.md")).toContain("design specification, its tokens and its props are in `DESIGN.md`");
    expect(await read("components/ui/button.tsx")).toContain("Button");
  });

  it("gives JavaScript Vite projects the same page without its types", async () => {
    const config = quickConfig("stillform-js");
    config.projectType = "frontend";
    config.language = "javascript";
    config.backend = undefined;
    config.deployment = [];
    config.frontend = { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } };

    const destination = await scaffold(config);
    const read = (file: string) => readFile(path.join(destination, file), "utf8");

    expect(await read("src/App.jsx")).toContain('import Omni from "./components/Omni";');
    for (const file of ["Omni.jsx", "omni-core.js", "template-kit.js"]) {
      expect(await read(`src/components/${file}`), file).not.toMatch(/\bimport type\b|\b(type|interface) [A-Z]\w*( = | \{)/);
    }
    await expect(read("src/components/Omni.tsx")).rejects.toThrow();
  });

  it("places the selected design inside frontend/ for fullstack projects", async () => {
    const config = quickConfig("stillform-stack");
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style: "omni" };

    const destination = await scaffold(config);

    expect(await readFile(path.join(destination, "frontend/DESIGN.md"), "utf8")).toContain("# Omni Vision");
    expect(await readFile(path.join(destination, "frontend/components/Omni.tsx"), "utf8")).toContain("export default function Omni");
    expect(await readFile(path.join(destination, "frontend/media.lock.json"), "utf8")).toContain('"template": "omni"');
    await expect(readFile(path.join(destination, "DESIGN.md"), "utf8")).rejects.toThrow();
  });

  it.each(UI_STYLE_IDS)("ships exactly the %s template's fonts, from the shared font store", async (style) => {
    const config = quickConfig(`fonts-${style}`);
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style };

    const destination = await scaffold(config);
    const sources = [await readFile(path.join(destination, "app/theme.css"), "utf8")];
    for (const file of await readdir(path.join(destination, "components"))) {
      if (/\.tsx?$/.test(file)) sources.push(await readFile(path.join(destination, "components", file), "utf8"));
    }
    const declared = new Set(sources.flatMap((source) =>
      [...source.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((match) => match[1])));
    if (declared.size === 0) return; // a template set in system typefaces

    const shipped: string[] = [];
    for (const family of await readdir(path.join(destination, "public/fonts"))) {
      for (const file of await readdir(path.join(destination, "public/fonts", family))) {
        shipped.push(`${family}/${file}`);
        if (file === "LICENSE.txt") continue;
        expect(await readFile(path.join(destination, "public/fonts", family, file)))
          .toEqual(await readFile(path.resolve("templates/ui.catalog/fonts", family, file)));
      }
    }
    const families = [...new Set([...declared].map((url) => url.split("/")[0]))];
    expect(shipped.filter((file) => !file.endsWith("/LICENSE.txt")).sort()).toEqual([...declared].sort());
    expect(shipped.filter((file) => file.endsWith("/LICENSE.txt")).sort())
      .toEqual(families.map((family) => `${family}/LICENSE.txt`).sort());
  });

  it("gives the plain Tailwind and shadcn starter a design foundation", async () => {
    const config = quickConfig("plain-starter");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];

    const destination = await scaffold(config);

    expect(await readFile(path.join(destination, "app/page.tsx"), "utf8"))
      .toContain("Built with Praxis");
    const design = await readFile(path.join(destination, "DESIGN.md"), "utf8");
    expect(design).toContain("Styling: Tailwind CSS with shadcn/ui-compatible primitives");
    expect(design).toMatch(/^---\nversion: "alpha"\n/);
    expect(design).toContain("this file is the whole specification");
    expect(design).not.toMatch(/Define the product palette|selected UI template/);
    expect(await readFile(path.join(destination, "app/theme.css"), "utf8")).toContain("--primary: #111827;");
    const readme = await readFile(path.join(destination, "README.md"), "utf8");
    expect(readme).not.toContain("selected UI template's design specification");
    expect(readme).toContain("No UI template was selected.");
    await expect(readFile(path.join(destination, "NOTICE"), "utf8")).rejects.toThrow();
  });
});
