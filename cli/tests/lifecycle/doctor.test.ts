import { existsSync } from "node:fs";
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
      frontend: { framework: "vite", styling: "tailwind-shadcn", ui: { mode: "template", style: "omni" } },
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
    await rm(path.join(project, "src/platform/cache.ts"));
    const report = await doctor(project);
    expect(report.ok).toBe(false);
    expect(report.findings).toContainEqual(expect.objectContaining({
      severity: "error", code: "file-missing", module: "cache.redis", file: "src/platform/cache.ts",
    }));
    expect(formatDoctorReport(report)).toMatch(/^FAILED: 1 error/m);
    expect((await doctor(project, { ignore: ["src/platform/cache.ts"] })).ok).toBe(true);
    // With every file of the module gone, the module itself is reported.
    await rm(path.join(project, "test/integration/cache.test.ts"));
    expect((await doctor(project)).findings).toContainEqual(expect.objectContaining({
      severity: "error", code: "module-missing", module: "cache.redis",
    }));
  });

  it("reports config-vs-code drift: wiring and dependencies of a listed module", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("  rateLimit.store = redisRateLimitStore(cache);\n", ""));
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
    const withRedis = await generate(flowConfig({ name: "other", backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    for (const file of ["src/platform/cache.ts", "test/integration/cache.test.ts"]) {
      await writeFile(path.join(project, file), await readFile(path.join(withRedis, file)));
    }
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
    await rm(path.join(project, "src/platform/cache.ts"));
    await rm(path.join(project, "test/integration/cache.test.ts"));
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

  it("ships a well-formed changelog that records F1, F2 and the Node 20 gitleaks pin", () => {
    const changelog = loadModuleChangelog();
    expect(changelog.modules["database.postgres"].map((entry) => entry.id)).toContain("F1");
    expect(changelog.modules["database.mongo"].map((entry) => entry.id)).toContain("F1");
    expect(changelog.modules["pro.django"].map((entry) => entry.id)).toContain("F2");
    for (const module of ["pro.django", "pro.gin"]) {
      expect(changelog.modules[module].map((entry) => entry.id)).toContain("gitleaks-node20");
    }
    for (const entries of Object.values(changelog.modules)) {
      // 1.4.4 is the last published release; 1.4.5 entries cover projects from main before their fix,
      // 1.4.6 ones defects every 1.x release wrote, 2.2.0 ones those 2.x releases wrote too.
      for (const entry of entries) expect(["1.4.4", "1.4.5", "1.4.6", "2.2.0"]).toContain(entry.affectedThrough);
    }
  });

  it("finds the secret name Terraform does not create and the budget that never alerts in a 2.2.0 project", async () => {
    const project = await generate(proConfig("go-gin", ["terraform"], "aws"));
    const defects = async () => (await doctor(project)).findings.filter((item) => item.code === "known-defect").map((item) => item.module);
    expect(await defects()).toEqual([]);
    const manifestPath = path.join(project, "k8s/base/external-secret.yaml");
    await writeFile(manifestPath, (await readFile(manifestPath, "utf8")).replace(/key: \S+-production\/application/, "key: orders/production"));
    const mainPath = path.join(project, "infra/terraform/main.tf");
    await writeFile(mainPath, (await readFile(mainPath, "utf8")).replace(/(time_unit {4}= "MONTHLY"\n)( {2}notification \{[^}]*\}\n)+/, "$1"));
    await withoutFingerprints(project, { praxisVersion: "2.2.0" });
    expect(await defects()).toEqual(expect.arrayContaining(["infra.kubernetes", "infra.terraform.aws"]));
    // Without Terraform the secret is the reader's own to name.
    await rm(path.join(project, "infra"), { recursive: true });
    expect(await defects()).toEqual([]);
  });

  it.each(["python-django", "go-gin"] as const)("finds and fixes the Node 20 gitleaks pin a %s project from 1.4.6 carries", async (stack) => {
    const project = await generate(proConfig(stack, []));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, JSON.stringify({ ...record, praxisVersion: "1.4.6" }));
    const ci = path.join(project, ".github/workflows/ci.yml");
    const pinned = "gitleaks/gitleaks-action@e0c47f4f8be36e29cdc102c57e68cb5cbf0e8d1e # v3.0.0";
    const old = "gitleaks/gitleaks-action@ff98106e4c7b2bc287b24eaf42907196329070c7 # v2.3.9";
    // Fresh output already has v3.
    expect(await readFile(ci, "utf8")).toContain(pinned);
    expect(codes(await doctor(project))).not.toContain("known-defect");
    // As 1.4.6 wrote it, with the fingerprint of that file, so --fix knows it is unedited.
    await writeFile(ci, (await readFile(ci, "utf8")).replace(pinned, old));
    await withoutFingerprints(project, { praxisVersion: "1.4.6" });
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({
      code: "known-defect", module: stack === "go-gin" ? "pro.gin" : "pro.django", message: expect.stringContaining("gitleaks-node20"),
    }));
    // Without fingerprints the file's origin is unknown: --force applies the one-line replacement.
    const fixed = await doctor(project, { fix: true, force: true });
    expect(fixed.fixes).toContainEqual(expect.objectContaining({ id: "gitleaks-node20", file: ".github/workflows/ci.yml", status: "applied" }));
    expect(await readFile(ci, "utf8")).toContain(pinned);
    expect(await readFile(ci, "utf8")).not.toContain("ff98106e4c7b2bc287b24eaf42907196329070c7");
  });

  it("accepts wiring that gained lines (a back-relation the resource generator adds to User), not wiring that lost one", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } }));
    const schemaPath = path.join(project, "prisma/schema.prisma");
    const schema = await readFile(schemaPath, "utf8");
    const createdAt = '  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamptz(3)\n';
    expect(schema).toContain(createdAt);
    await writeFile(schemaPath, schema.replace(createdAt, `${createdAt}  orders       Order[]  @relation("OrderOwner")\n`));
    expect((await doctor(project)).findings.filter((item) => item.code === "wiring-missing")).toEqual([]);
    await writeFile(schemaPath, schema.replace('  passwordHash String   @map("password_hash")\n', ""));
    expect((await doctor(project)).findings).toContainEqual(expect.objectContaining({ code: "wiring-missing", module: "auth.self-hosted", file: "prisma/schema.prisma" }));
  });

  it("finds and fixes the missing mysql2 override (GHSA-f763-mv98-7rv9) in an Express project", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } }));
    const manifestPath = path.join(project, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    // Each patched version only where Prisma pins it (npm's nested overrides).
    expect(manifest.overrides).toEqual({ "@prisma/config": { effect: "3.22.6" }, prisma: { mysql2: "3.26.1" } });
    expect(codes(await doctor(project))).not.toContain("known-defect");
    // As the build before the fix wrote it.
    manifest.overrides = { effect: "3.22.6" };
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    await withoutFingerprints(project, { praxisVersion: "1.4.6" });
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({
      code: "known-defect", module: "server.express", message: expect.stringContaining("mysql2-advisory"),
    }));
    const fixed = await doctor(project, { fix: true });
    expect(fixed.fixes).toContainEqual(expect.objectContaining({ id: "mysql2-advisory", file: "package.json", status: "applied" }));
    expect(JSON.parse(await readFile(manifestPath, "utf8")).overrides).toEqual({ effect: "3.22.6", mysql2: "3.26.1" });
  });

  it("recognises a 1.x Express layout and adds no 2.0 files to it", async () => {
    const project = await generate(flowConfig());
    await rm(path.join(project, "src/platform"), { recursive: true });
    await mkdir(path.join(project, "src/lib"), { recursive: true });
    await writeFile(path.join(project, "src/lib/env.ts"), "export const port = 4000;\n");
    await withoutFingerprints(project, { praxisVersion: "1.4.6" });
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "express-layout-1x", severity: "warning", file: "src/server.ts" }));
    const fixed = await doctor(project, { fix: true });
    expect(fixed.fixes.filter((fix) => fix.id === "template")).toEqual([]);
    expect(existsSync(path.join(project, "src/platform/lifecycle.ts"))).toBe(false);
  });

  it("recognises a 1.x Gin layout, still checks pro.gin defects and adds no 2.0 files to it", async () => {
    const project = await generate(proConfig("go-gin", []));
    await rm(path.join(project, "internal/platform"), { recursive: true });
    await mkdir(path.join(project, "internal/httpserver"), { recursive: true });
    await writeFile(path.join(project, "internal/httpserver/router.go"), "package httpserver\n");
    await withoutFingerprints(project, { praxisVersion: "1.4.6" });
    const report = await doctor(project);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "gin-layout-1x", severity: "warning", file: "internal/httpserver/router.go" }));
    const fixed = await doctor(project, { fix: true });
    expect(fixed.fixes.filter((fix) => fix.id === "template")).toEqual([]);
    expect(existsSync(path.join(project, "internal/platform/lifecycle/lifecycle.go"))).toBe(false);
    // A fresh 2.0 Gin project is not mistaken for one.
    expect(codes(await doctor(await generate(proConfig("go-gin", []))))).not.toContain("gin-layout-1x");
  });

  it("counts an anchor by its whole name, so config is not config-shape", async () => {
    const project = await generate(flowConfig());
    const config = await readFile(path.join(project, "src/config/index.ts"), "utf8");
    expect(config).toContain("// @praxis:config-shape");
    expect(codes(await doctor(project))).not.toContain("anchor-duplicated");
    await writeFile(path.join(project, "src/config/index.ts"), `${config}\n  // @praxis:config\n`);
    expect((await doctor(project)).findings).toContainEqual(expect.objectContaining({
      code: "anchor-duplicated", file: "src/config/index.ts", message: expect.stringContaining("appears 2 times"),
    }));
  });
});
