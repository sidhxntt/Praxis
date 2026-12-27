import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isUiStyleId,
  supportsUiTemplate,
  supportsUiTemplates,
  TEMPLATE_IDS,
  UI_STYLE_IDS,
  UI_STYLES,
  uiStylesFor,
} from "../../src/ui/catalog";

describe("UI style catalog", () => {
  it("lists the templates that have a folder, out of the ten there will be", () => {
    expect(TEMPLATE_IDS).toHaveLength(10);
    expect([...UI_STYLE_IDS]).toEqual(TEMPLATE_IDS.filter((id) => existsSync(path.resolve("templates", `ui.${id}`, "manifest.json"))));
    expect(UI_STYLE_IDS).toContain("omni");
  });

  it("lists unique stable styles in a stable order", () => {
    expect(UI_STYLE_IDS.length).toBeGreaterThan(0);
    expect(new Set(UI_STYLE_IDS).size).toBe(UI_STYLE_IDS.length);
    expect([...UI_STYLE_IDS]).toEqual([...UI_STYLE_IDS].sort());
    expect(UI_STYLES.map(({ id }) => id)).toEqual([...UI_STYLE_IDS]);
  });

  it("describes every style and matches its template module", async () => {
    for (const style of UI_STYLES) {
      expect(style.description.length, style.id).toBeGreaterThan(0);
      expect(style.traits.length, style.id).toBeGreaterThan(0);
      const template = JSON.parse(await readFile(
        path.resolve("templates", `ui.${style.id}`, "template.json"),
        "utf8",
      ));
      expect(template).toMatchObject({
        id: style.id,
        name: style.label,
        description: style.description,
        traits: [...style.traits],
        theme: style.theme,
      });
    }
  });

  it("recognizes only catalog style IDs", () => {
    expect(isUiStyleId("omni")).toBe(true);
    expect(isUiStyleId("apple")).toBe(false);
    expect(isUiStyleId("not-a-style")).toBe(false);
    expect(isUiStyleId(null)).toBe(false);
  });

  it("offers a framework the templates whose manifests ship for it", () => {
    for (const style of UI_STYLES) expect(style.frameworks, style.id).toEqual(["next", "vite", "vue", "astro", "angular"]);
    for (const framework of ["next", "vite", "vue", "astro", "angular"]) {
      expect(supportsUiTemplates(framework)).toBe(true);
      expect(uiStylesFor(framework).every((style) => supportsUiTemplate(style.id, framework))).toBe(true);
    }
    expect(uiStylesFor("next")).toHaveLength(UI_STYLE_IDS.length);
    expect(supportsUiTemplates(undefined)).toBe(false);
    expect(supportsUiTemplate("omni", "svelte")).toBe(false);
  });
});
