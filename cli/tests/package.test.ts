import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { UI_STYLE_IDS } from "../src/ui/catalog";
import packageJson from "../package.json";

const run = promisify(execFile);

describe("published package contents", () => {
  it("targets the public npm registry", () => {
    expect(packageJson.name).toBe("praxiflow");
    expect(packageJson.publishConfig.registry).toBe("https://registry.npmjs.org");
    expect(packageJson.publishConfig.access).toBe("public");
    expect(packageJson.repository.url).toBe("git+https://github.com/sidhxntt/Praxis.git");
    expect(packageJson.bin.praxiflow).toBe("dist/index.js");
  });

  it("ships every runtime UI artifact and excludes authoring/test sources", async () => {
    const { stdout } = await run("npm", [
      "pack",
      "--dry-run",
      "--json",
      "--cache",
      path.join(os.tmpdir(), "praxis-ui-npm-cache"),
    ], { cwd: path.resolve("."), maxBuffer: 20 * 1024 * 1024 });
    const report = JSON.parse(stdout) as Array<{ files: Array<{ path: string }> }>;
    const files = report[0].files.map(({ path: file }) => file);

    for (const id of UI_STYLE_IDS) {
      expect(files, `${id} manifest`).toContain(`templates/ui.${id}/manifest.json`);
      expect(files, `${id} design guide`).toContain(`templates/ui.${id}/files/shared/DESIGN.md`);
      expect(files.some((file) => file.startsWith(`templates/ui.${id}/files/next-ts/`)), id)
        .toBe(true);
      expect(files.some((file) => file.startsWith(`templates/ui.${id}/files/vite-js/`)), id)
        .toBe(true);
    }
    expect(files).toContain("templates/ui.catalog/catalog.json");
    // praxiflow doctor reads the module changelog at run time.
    expect(files).toContain("module-changelog.json");
    expect(files).toContain("README.md");
    expect(files).toContain("LICENSE.txt");
    expect(files).toContain("templates/ui.catalog/gallery/index.html");
    expect(files.some((file) => file.startsWith("templates/ui.catalog/gallery/_next/static/") && file.endsWith(".js")))
      .toBe(true);
    expect(files.some((file) => file.startsWith("templates/ui.catalog/gallery/_next/static/") && file.endsWith(".css")))
      .toBe(true);
    for (const id of UI_STYLE_IDS) {
      expect(files, `${id} live preview`).toContain(`templates/ui.catalog/gallery/live/${id}/index.html`);
    }
    expect(files.some((file) => file.startsWith("templates/ui.catalog/gallery/live/assets/") && file.endsWith(".js")))
      .toBe(true);
    expect(files.filter((file) => file.startsWith("templates/ui.catalog/gallery/previews/")))
      .toHaveLength(UI_STYLE_IDS.length * 3);
    expect(files.some((file) => file.startsWith("templates/designs/"))).toBe(false);
    expect(files.some((file) => /templates\/ui\.[^/]+\/(brief\.txt|template\.json)$/.test(file))).toBe(false);
    expect(files.some((file) => file.startsWith("tests/"))).toBe(false);
    expect(files.some((file) => file.startsWith("scripts/"))).toBe(false);
  }, 30_000);

  it("packs every project's ignore file and keeps executables executable", async () => {
    const report = await packReport();
    const files = new Map(report.files.map((file) => [file.path, file]));

    // npm never packs a file named .gitignore; templates store it as
    // "gitignore" and the composer renames it (F3).
    for (const template of [
      "frontend.next/files/common",
      "frontend.vite/files/common",
      "frontend.vue/files/common",
      "frontend.astro/files/common",
      "frontend.angular/files/common",
      "backend.express/files/typescript",
      "backend.express/files/javascript",
      "base.workspace/files/common",
      "pro.django/files/common",
      "pro.gin/files/common",
    ]) {
      expect(files.has(`templates/${template}/gitignore`), template).toBe(true);
    }
    const sourceDotfiles = (await listFiles(path.resolve("templates")))
      .filter((file) => [".gitignore", ".npmrc"].includes(path.basename(file)));
    expect(sourceDotfiles, "dotfiles npm drops from the package").toEqual([]);

    expect(files.get("templates/pro.django/files/common/manage.py")?.mode).toBe(0o755);
  }, 30_000);
});

async function packReport(): Promise<{ files: Array<{ path: string; mode: number }> }> {
  const { stdout } = await run("npm", [
    "pack",
    "--dry-run",
    "--json",
    "--cache",
    path.join(os.tmpdir(), "praxis-ui-npm-cache"),
  ], { cwd: path.resolve("."), maxBuffer: 20 * 1024 * 1024 });
  return (JSON.parse(stdout) as Array<{ files: Array<{ path: string; mode: number }> }>)[0];
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.name === "node_modules") return [];
    return entry.isDirectory() ? listFiles(file) : [file];
  }));
  return nested.flat();
}
