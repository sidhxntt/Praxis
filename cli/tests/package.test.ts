import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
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
      expect(files, `${id} media lock`).toContain(`templates/ui.${id}/media.lock.json`);
      expect(files, `${id} design guide`).toContain(`templates/ui.${id}/files/shared/DESIGN.md`);
      expect(files.some((file) => file.startsWith(`templates/ui.${id}/files/next-ts/`)), id)
        .toBe(true);
      expect(files.some((file) => file.startsWith(`templates/ui.${id}/files/vite-js/`)), id)
        .toBe(true);
    }
    expect(files).toContain("templates/ui.catalog/catalog.json");
    // praxiflow doctor reads the module changelog at run time.
    expect(files).toContain("module-changelog.json");
    // praxiflow verify runs the capability specs; the build bundles them out of scripts/ into one file.
    expect(files).toContain("dist/capability-specs.json");
    expect(files).toContain("README.md");
    expect(files).toContain("LICENSE.txt");
    expect(files).toEqual(expect.arrayContaining(["index.html", "view.html", "THIRD-PARTY-LICENSES.txt"].map((file) => `templates/ui.catalog/gallery/${file}`)));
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
    // Authoring sources, and the films: one template's film is larger than this whole package.
    expect(files.filter((file) => /templates\/ui\.[^/]+\/(design\.md|template\.json|baselines\/)/.test(file))).toEqual([]);
    expect(files.filter((file) => /templates-media\/.*\/(film|frames)/.test(file))).toEqual([]);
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
      "server.express/files/typescript",
      "base.workspace/files/common",
      "server.django/files/common",
      "server.gin/files/common",
    ]) {
      expect(files.has(`templates/${template}/gitignore`), template).toBe(true);
    }
    const sourceDotfiles = (await listFiles(path.resolve("templates")))
      .filter((file) => [".gitignore", ".npmrc"].includes(path.basename(file)));
    expect(sourceDotfiles, "dotfiles npm drops from the package").toEqual([]);

    expect(files.get("templates/server.django/files/common/manage.py")?.mode).toBe(0o755);
  }, 30_000);

  // Every `npx praxiflow` downloads the whole tarball. The budgets were 19 MB packed,
  // 28.9 MB unpacked and 2,360 files with the 18 heroes, whose pictures were in the
  // package. The landing-page templates' films are not (docs/ui-templates.md, "Media").
  // Measured with ten templates: 8.17 MB packed, 15.61 MB unpacked, 1,711 files, and
  // about 100 kB of headroom. One template adds 0.3 to 0.7 MB packed (at most 400 KB of
  // stills, three screenshots, its live preview, its core twice and thin wrappers) and
  // 44 files; set all three to the measured size when one is added or removed, and never
  // raise one to make another change fit. The entry budget was 1,720 with 1,720 used;
  // praxiflow feature needs two files (dist/cli/feature.js and its output schema, its
  // content comes from the templates already here), and praxiflow adopt seven modules in
  // dist/adopt/ and its output schema: code to read a repository and check a stage, no
  // templates, so 1,730 are used with none to spare. The unpacked budget was 15,710,000:
  // adopt is 140 kB of code and text and the Terraform fixes about 50 kB, so 15,816,000
  // were used. praxiflow add on adopted projects (dist/lifecycle/wiring.js) is one more module
  // and 34 kB of code and text, so 1,731 files and 15,857,000 bytes were used. Keeping an
  // adopted API's answers what they were (dist/adopt/answers.js) is one more module and 43 kB
  // of code and text: 1,732 files and 15,900,000 bytes. Adopting a backend
  // in a folder is 20 kB more, in the same files. Comparing the business logic with the old
  // code (dist/adopt/logic.js and logicTypescript.js) is two modules and 84 kB of code and
  // text. The checks that read imports, database calls and copied functions without a tool
  // (dist/foundation/source.js, expressImports.js, passedDatabase.js, duplicates.js) are four
  // modules and 35 kB. Checking that a file add writes fits an older project's Terraform
  // (dist/lifecycle/terraform.js) is one module, 20 kB with its text and the Azure recovery.
  // Together 1,739 files and 16,070,000 bytes, and 8,270,000 bytes packed,
  // which is what people download: 0.3 per cent more, all of it code.
  // Taking adopt apart into what is shared and one folder for Express (dist/adopt/stack.js,
  // registry.js, stacks/express/ and others) is 17 modules more and little new code: each compiled
  // module has its own header and async helper, 31 kB together. 1,756 files, 16,102,000 bytes and
  // 8,277,000 packed. A stack that is added to adopt brings its own allowance, with the reason,
  // in tests/adopt/stacks/<id>/budget.json, so these three stay what they are.
  // Keeping stored Idempotency-Key answers with the credentials that got them is 4 kB of template
  // code and tests; the unpacked budget has 20 kB more, with some room for fixes like it.
  // The dashboard of praxiflow view and the gallery on shadcn/ui: React, Radix UI and Recharts are
  // one shared build for the two pages, with their licence texts. With the server's part of it (the
  // history, Git and the features) that is 671 kB more and 124 kB packed, 1.5 per cent; the
  // gallery's old hero and its five font files went.
  // Recharts 3.11 is 83 kB more than 3.8, 20 kB packed.
  const PACKED_BUDGET = 8_440_000;
  const UNPACKED_BUDGET = 16_885_000;
  const ENTRY_BUDGET = 1_760;

  it("stays inside the package size budget", async () => {
    const report = await packReport();
    const allowed = { packed: PACKED_BUDGET, unpacked: UNPACKED_BUDGET, entries: ENTRY_BUDGET };
    for (const file of (await listFiles(path.resolve("tests/adopt"))).filter((name) => path.basename(name) === "budget.json")) {
      const { reason, ...added } = JSON.parse(await readFile(file, "utf8")) as { reason: string } & typeof allowed;
      expect(reason, file).toMatch(/\S/);
      for (const key of ["packed", "unpacked", "entries"] as const) allowed[key] += added[key];
    }
    expect(report.size, `packed ${report.size} bytes`).toBeLessThanOrEqual(allowed.packed);
    expect(report.unpackedSize, `unpacked ${report.unpackedSize} bytes`).toBeLessThanOrEqual(allowed.unpacked);
    expect(report.entryCount).toBeLessThanOrEqual(allowed.entries);
  }, 30_000);

  it("ships each font file once and nothing only a compiler or debugger reads", async () => {
    const report = await packReport();
    const fonts = new Map<string, string[]>();
    for (const { path: file } of report.files) {
      if (!file.endsWith(".woff2")) continue;
      const digest = createHash("sha256").update(await readFile(path.resolve(file))).digest("hex");
      fonts.set(digest, [...fonts.get(digest) ?? [], file]);
    }
    // The gallery app bundles its own copy of Instrument Serif through next/font.
    const repeated = [...fonts.values()].map((copies) =>
      copies.filter((file) => !file.startsWith("templates/ui.catalog/gallery/"))).filter((copies) => copies.length > 1);
    expect(repeated).toEqual([]);
    expect(report.files.some(({ path: file }) => /^templates\/ui\.(?!catalog\/)[^/]+\/.*\.woff2$/.test(file))).toBe(false);

    // The package is a command, not a library: no source maps or type declarations.
    expect(report.files.filter(({ path: file }) => /^dist\/.*\.(map|d\.ts)$/.test(file))).toEqual([]);
    const { compilerOptions } = JSON.parse(await readFile(path.resolve("tsconfig.json"), "utf8")) as {
      compilerOptions: { sourceMap?: boolean; declaration?: boolean };
    };
    expect(compilerOptions.sourceMap ?? false).toBe(false);
    expect(compilerOptions.declaration ?? false).toBe(false);
  }, 30_000);
});

interface PackReport {
  size: number;
  unpackedSize: number;
  entryCount: number;
  files: Array<{ path: string; mode: number }>;
}

async function packReport(): Promise<PackReport> {
  const { stdout } = await run("npm", [
    "pack",
    "--dry-run",
    "--json",
    "--cache",
    path.join(os.tmpdir(), "praxis-ui-npm-cache"),
  ], { cwd: path.resolve("."), maxBuffer: 20 * 1024 * 1024 });
  return (JSON.parse(stdout) as PackReport[])[0];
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
