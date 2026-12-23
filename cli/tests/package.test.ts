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

  // Every `npx praxiflow` downloads the whole tarball. It was 14.8 MB packed
  // (20.3 MB unpacked, 1,144 files) with nine copies of Inter Tight and the
  // compiler's source maps and type declarations; the budget keeps it near
  // the 12.9 MB it is now. Raise it deliberately, in review, never to make a
  // change fit.
  // Raised from 13,500,000 when phases 3 and 4 met on feat/praxis-2: server.django and
  // server.gin with their generators and the capabilities' Django and Gin overlays, and the
  // Supabase and Convex generators, verify steps and capability overlays. Each slice raised it
  // on its own branch (to 13.55, 13.6, 13.6 and 13.65 MB); with pro.core, pro.django and pro.gin
  // removed the whole is 13.75 MB packed, and the budget keeps about 50 kB of headroom. Raised
  // from 13,800,000 when phases 5 and 6 met there (the Django and Gin workspace and deploy
  // files, the command schemas and upgrade): 13.80 MB packed, about 50 kB of headroom.
  // Raised from 13,850,000 for foundation.design, the design and agent kit every
  // frontend gets (docs/design-kit.md), stored once: 410 files, about 4.9 MB packed
  // (web-design 2.9 MB with its stand-in fonts and kit shots, ui-sound 2.3 MB of
  // audio with the .wav takes left out, brand 0.8 MB, app-design 0.4 MB, the
  // MIT threejs and web-motion skills and the agent guides 0.7 MB). 18.75 MB
  // packed, about 50 kB of headroom. Most of it is temporary placeholder content
  // (spec section 17): lower the budget again when it is replaced. Raised once from
  // 18,800,000 for the heroes on every framework (docs/hero-porting.md): the Hana pilot
  // packs to 18.79 MB with all of its nine targets; each hero ported after it trades its
  // four React components for one core (TS and JS) plus thin wrappers and five more
  // theme.css copies, about +8 kB packed at worst, so 17 more heroes fit with room to spare
  // and no porter has to touch this file.
  const PACKED_BUDGET = 19_000_000;
  // Raised from 19,000,000 for the Praxis 2.0 templates shipped beside the 1.x
  // ones (server.express, serverless.supabase, serverless.convex), then from
  // 19,500,000 when wave 2 met on feat/praxis-2: each slice fitted alone, but
  // the generators, verify, sync/explain/status (with three --json schemas in
  // schema/) and the state-machine builder together are 19.56 MB of code and
  // no assets; then from 19,750,000 when the five Express capability groups
  // (auth, jobs, integrations, observability, operations) met there: their
  // Express overlays and tests in the pro.capability.* folders are 20.08 MB
  // together; then from 20,250,000 when phases 3 and 4 met there (server.django,
  // server.gin, the Supabase and Convex generators and every stack's capability
  // overlays, with the Express gaps and frontend baseline slices): 21.31 MB with the
  // 1.x Pro templates removed, about 100 kB of headroom; then from 21,400,000 for
  // full-stack across languages (phase 5: the Django and Gin workspace, CI, deploy
  // files and the end-to-end script, 21.44 MB alone) and phase 6 (a committed --json
  // schema for every command and praxiflow upgrade, 21.43 MB alone), 21.55 MB together,
  // keeping about 100 kB of headroom; then from 21,650,000 for foundation.design
  // (6.8 MB unpacked, 28.42 MB in all), keeping about 100 kB of headroom; then from
  // 28,520,000 when praxiflow view (the dashboard's page, server and data, about 70 kB)
  // and the terminal theme, banner and finish card met: 28.53 MB, about 100 kB of headroom;
  // then from 28,630,000, once, for the heroes on every framework: the Hana pilot
  // (nine targets) left the whole at 28.53 MB, because its core (33 kB in TS and in JS)
  // replaced four 30 kB React components; vue, astro and angular add 44 kB of wrappers,
  // pages and theme.css. Allowing +15 kB for each of the 17 heroes still to port.
  const UNPACKED_BUDGET = 28_900_000;
  // Raised from 1,050 for the Praxis 2.0 modules (server.express beside
  // backend.express until the resolver switches over, serverless.supabase,
  // serverless.convex), then from 1,250 for the Express overlays of the five
  // capability groups (1,321 files together), then from 1,400 when phases 3
  // and 4 met on feat/praxis-2 (1,557 files with pro.core, pro.django and
  // pro.gin removed), then from 1,580 when phases 5 and 6 met there (1,583 files:
  // the Django and Gin workspace, CI and deploy files, and seven more command schemas),
  // then from 1,600 for foundation.design's 410 files (2,001 in all; 214 of them
  // are the kit's fonts, images and sounds), then from 2,025, once, for the heroes on
  // every framework: a hero on all nine targets adds 18 files (core-ts, core-js, and
  // page, wrapper and theme.css for vue, astro and angular); Hana took it to 2,028, and
  // 17 more heroes add 306.
  const ENTRY_BUDGET = 2_360;

  it("stays inside the package size budget", async () => {
    const report = await packReport();
    expect(report.size, `packed ${report.size} bytes`).toBeLessThanOrEqual(PACKED_BUDGET);
    expect(report.unpackedSize, `unpacked ${report.unpackedSize} bytes`).toBeLessThanOrEqual(UNPACKED_BUDGET);
    expect(report.entryCount).toBeLessThanOrEqual(ENTRY_BUDGET);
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
