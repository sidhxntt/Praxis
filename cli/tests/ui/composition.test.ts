import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import { resolveModules } from "../../src/config/resolver";
import { LegacyPraxisConfig, quickConfig } from "../../src/config/schema";
import { UI_STYLE_IDS } from "../../src/ui/catalog";
// @ts-expect-error The authoring script is plain ESM without type declarations.
import { parseBrief } from "../../scripts/ui/add-template.mjs";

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
  it("replaces a frontend-only starter with the hero exactly as its template ships it and its design system as DESIGN.md", async () => {
    const config = quickConfig("stillform");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style: "ora" };

    const destination = await scaffold(config);
    const brief = parseBrief(await readFile(path.resolve("templates/ui.ora/brief.txt"), "utf8"));

    expect(await readFile(path.join(destination, "app/page.tsx"), "utf8"))
      .toContain('import OraCall from "../components/OraCall";');
    // The template's file (the brief's component, or its wrapper once the hero is built on a core; ui:verify checks which).
    expect(await readFile(path.join(destination, "components/OraCall.tsx"), "utf8"))
      .toBe(await readFile(path.resolve("templates/ui.ora/files/next-ts/components/OraCall.tsx"), "utf8"));
    const design = await readFile(path.join(destination, "DESIGN.md"), "utf8");
    expect(design).toMatch(/^---\nversion: "alpha"\nname: "Ora"\n/);
    expect(design).toContain("\n# Ora · AI voice receptionist hero\n");
    expect(design).toContain(brief.design.split("\n\n")[1].trim());
    expect(design).toContain("## Customising the hero");
    expect(design).toContain("## Hero reference");
    expect(await readFile(path.join(destination, "app/theme.css"), "utf8")).toContain("--primary-foreground: #0846c4;");
    expect(await readFile(path.join(destination, "app/globals.css"), "utf8")).toContain('@import "./theme.css";');
    expect(await readFile(path.join(destination, "NOTICE"), "utf8")).toContain("LICENCE NOT CONFIRMED");
    expect(await readFile(path.join(destination, "public/fonts/inter-tight/LICENSE.txt"), "utf8")).toContain("Open Font License");
    expect(await readFile(path.join(destination, "README.md"), "utf8"))
      .toContain("design specification, its tokens and its props are in `DESIGN.md`");
    expect(await readFile(path.join(destination, "components/ui/button.tsx"), "utf8"))
      .toContain("Button");
  });

  it("gives JavaScript Vite projects the same hero without its types", async () => {
    const config = quickConfig("stillform-js");
    config.projectType = "frontend";
    config.language = "javascript";
    config.backend = undefined;
    config.deployment = [];
    config.frontend = { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "sayso" } };

    const destination = await scaffold(config);

    expect(await readFile(path.join(destination, "src/App.jsx"), "utf8"))
      .toContain('import Sayso from "./components/Sayso";');
    expect(await readFile(path.join(destination, "src/components/Sayso.jsx"), "utf8"))
      .toBe(await readFile(path.resolve("templates/ui.sayso/files/vite-js/src/components/Sayso.jsx"), "utf8"));
    expect(await readFile(path.join(destination, "src/components/Sayso.jsx"), "utf8")).not.toMatch(/\bimport type\b|\btype [A-Z]\w* = /);
    await expect(readFile(path.join(destination, "src/components/Sayso.tsx"), "utf8")).rejects.toThrow();
  });

  it("places the selected design inside frontend/ for fullstack projects", async () => {
    const config = quickConfig("stillform-stack");
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style: "ora" };

    const destination = await scaffold(config);

    expect(await readFile(path.join(destination, "frontend/DESIGN.md"), "utf8"))
      .toContain("# Ora");
    expect(await readFile(path.join(destination, "frontend/components/OraCall.tsx"), "utf8"))
      .toContain("export default function OraCall");
    await expect(readFile(path.join(destination, "DESIGN.md"), "utf8"))
      .rejects.toThrow();
  });

  it.each(UI_STYLE_IDS)("ships exactly the %s hero's fonts, from the shared font store", async (style) => {
    const config = quickConfig(`fonts-${style}`);
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    config.frontend!.ui = { mode: "template", style };

    const destination = await scaffold(config);
    const sources = [await readFile(path.join(destination, "app/theme.css"), "utf8")];
    for (const file of await readdir(path.join(destination, "components"))) {
      if (file.endsWith(".tsx")) sources.push(await readFile(path.join(destination, "components", file), "utf8"));
    }
    const declared = new Set(sources.flatMap((source) =>
      [...source.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((match) => match[1])));
    expect(declared.size, style).toBeGreaterThan(0);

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
