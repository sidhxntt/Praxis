import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { proCapabilities } from "../../src/config/pro";
import { loadModuleChangelog } from "../../src/lifecycle/changelog";
import { formatDoctorReport, runDoctor } from "../../src/lifecycle/doctor";
import { cleanupScratch, flowConfig, generate, proConfig, scratch, VERSION, withoutFingerprints } from "./helpers";

afterEach(cleanupScratch);

const doctor = (cwd: string, extra: Partial<Parameters<typeof runDoctor>[0]> = {}) =>
  runDoctor({ cwd, praxisVersion: VERSION, ...extra });

const codes = (report: Awaited<ReturnType<typeof runDoctor>>) => report.findings.map((item) => item.code);

describe("praxiflow doctor", () => {
  it.each([
    ["Flow fullstack", flowConfig({
      projectType: "fullstack",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
      deployment: ["docker", "vercel", "railway"],
    })],
    ["Flow hero frontend", flowConfig({
      projectType: "frontend",
      frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "sora" } },
      backend: undefined,
      deployment: ["docker"],
    })],
    ["Flow JavaScript Mongo backend", flowConfig({
      language: "javascript",
      backend: { framework: "express", database: "mongo", auth: "clerk", cache: "memcached" },
      deployment: ["docker", "render"],
    })],
    ["Pro Django, every capability", proConfig("python-django", [...proCapabilities], "aws")],
    ["Pro Go, minimal", proConfig("go-gin", [])],
    ["Pro Go, every capability", proConfig("go-gin", [...proCapabilities], "gcp")],
  ])("passes on fresh %s output", async (_label, config) => {
    const project = await generate(config);
    const report = await doctor(project);
    expect(report.findings.filter((item) => item.severity !== "info")).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it("fails after a module file is deleted, and --ignore accepts it", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    await rm(path.join(project, "src/lib/cache.ts"));
    const report = await doctor(project);
    expect(report.ok).toBe(false);
    expect(report.findings).toContainEqual(expect.objectContaining({
      severity: "error", code: "module-missing", module: "cache.redis",
    }));
    expect(formatDoctorReport(report)).toMatch(/^FAILED: 1 error/m);
    expect((await doctor(project, { ignore: ["src/lib/cache.ts"] })).ok).toBe(true);
  });

  it("reports config-vs-code drift: wiring and dependencies of a listed module", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("  await connectCache();\n", ""));
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    delete packageJson.dependencies.redis;
    await writeFile(packagePath, JSON.stringify(packageJson));
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "wiring-missing", module: "cache.redis", file: "src/server.ts" }));
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "dependency-missing", module: "cache.redis" }));
  });

  it("reports removed and duplicated anchors", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    const contents = await readFile(server, "utf8");
    await writeFile(server, `${contents.replace("// @praxis:imports\n", "")}\n// @praxis:middleware\n`);
    const report = await doctor(project);
    expect(codes(report)).toEqual(expect.arrayContaining(["anchor-missing", "anchor-duplicated"]));
    expect(report.ok).toBe(false);
  });

  it("warns about a module that is wired in but not recorded", async () => {
    const project = await generate(flowConfig());
    await mkdir(path.join(project, "src/lib"), { recursive: true });
    const withRedis = await generate(flowConfig({ name: "other", backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    await writeFile(path.join(project, "src/lib/cache.ts"), await readFile(path.join(withRedis, "src/lib/cache.ts")));
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({ severity: "warning", code: "module-undeclared", module: "cache.redis" }));
    expect(report.ok).toBe(true);
    expect((await doctor(project, { strict: true })).ok).toBe(false);
  });

  it("compares praxisVersion with the running version", async () => {
    const project = await generate(flowConfig());
    expect(codes(await doctor(project, { praxisVersion: "10.0.0" }))).toContain("version-older");
    const newer = await doctor(project, { praxisVersion: "1.0.0" });
    expect(newer.findings).toContainEqual(expect.objectContaining({ code: "version-newer", severity: "warning" }));
  });

  it("folds per-file differences into one warning when another version wrote the project", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    await rm(path.join(project, "eslint.config.js"));
    // Without fingerprints, as before Praxis recorded them.
    await withoutFingerprints(project, { praxisVersion: "1.0.0" });
    const report = await doctor(project);
    const folded = report.findings.find((item) => item.code === "foundation-changed");
    expect(folded).toMatchObject({ severity: "warning", message: expect.stringContaining("npx praxiflow@1.0.0 doctor") });
    expect(folded?.details).toContainEqual(expect.objectContaining({ code: "file-missing", file: "eslint.config.js" }));
    expect(report.ok).toBe(true);
    // A module with none of its files is version-independent and still fails.
    await rm(path.join(project, "src/lib/cache.ts"));
    expect((await doctor(project)).findings).toContainEqual(expect.objectContaining({ code: "module-missing", severity: "error" }));
  });

  it("flags the F1 Prisma config written by 1.4.4 and earlier", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "postgres", auth: "none", cache: "none" } }));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, JSON.stringify({ ...record, praxisVersion: "1.4.4" }));
    // Fresh output from today's template does not have the defect.
    expect(codes(await doctor(project))).not.toContain("known-defect");

    await writeFile(
      path.join(project, "prisma.config.ts"),
      'import "dotenv/config";\nimport { defineConfig, env } from "prisma/config";\n\nexport default defineConfig({ datasource: { url: env("DATABASE_URL") } });\n',
    );
    const report = await doctor(project);
    expect(report.ok).toBe(false);
    expect(report.findings).toContainEqual(expect.objectContaining({
      code: "known-defect", module: "database.postgres", message: expect.stringContaining("F1"),
    }));
    // A project written after the fix is not flagged.
    await writeFile(recordPath, JSON.stringify({ ...record, praxisVersion: "1.4.5" }));
    expect(codes(await doctor(project))).not.toContain("known-defect");
  });

  it("flags the F2 CONN_MAX_AGE setting in Django projects without a recorded version", async () => {
    const project = await generate(proConfig("python-django", []));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    // The record as Praxis 1.x wrote it before it recorded its version.
    await writeFile(recordPath, JSON.stringify({
      schemaVersion: 2,
      name: record.name,
      projectType: "pro-backend",
      pro: { stack: "python-django", requestedCapabilities: [], resolvedCapabilities: [] },
      modules: ["pro.core", "pro.django", "pro.compose"],
      fingerprints: record.fingerprints,
    }));
    const settings = path.join(project, "config/settings/base.py");
    await writeFile(settings, (await readFile(settings, "utf8")).replace('"OPTIONS": {', '"CONN_MAX_AGE": 60,\n    "OPTIONS": {"pool": True},\n    "UNUSED": {'));
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "version-unknown" }));
    expect(report.findings).toContainEqual(expect.objectContaining({
      code: "known-defect", module: "pro.django", message: expect.stringContaining("F2"),
    }));
  });

  it("fails cleanly outside a project and on an invalid config", async () => {
    const root = await scratch();
    expect(codes(await doctor(root))).toEqual(["config-missing"]);
    await writeFile(path.join(root, "praxis.config.json"), "{\"name\": 1}");
    const report = await doctor(root);
    expect(codes(report)).toEqual(["config-invalid"]);
    expect(report.ok).toBe(false);
  });

  it("ships a well-formed changelog that records F1 and F2", () => {
    const changelog = loadModuleChangelog();
    expect(changelog.modules["database.postgres"].map((entry) => entry.id)).toContain("F1");
    expect(changelog.modules["database.mongo"].map((entry) => entry.id)).toContain("F1");
    expect(changelog.modules["pro.django"].map((entry) => entry.id)).toContain("F2");
    for (const entries of Object.values(changelog.modules)) {
      // 1.4.4 is the last published release; 1.4.5 entries cover projects from main before their fix.
      for (const entry of entries) expect(["1.4.4", "1.4.5"]).toContain(entry.affectedThrough);
    }
  });
});
