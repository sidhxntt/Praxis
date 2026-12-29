import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import { existsSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { FINGERPRINTS_FILE, readFingerprints } from "../../src/lifecycle/fingerprints";
import { readTree } from "../../src/lifecycle/tree";
import {
  cleanupScratch,
  flowConfig,
  generate,
  oldProject,
  scratch,
  VERSION,
  withoutFingerprints,
} from "./helpers";

afterEach(cleanupScratch);

const templatesRoot = path.resolve(__dirname, "../../templates");
const sha = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");
const codes = (report: Awaited<ReturnType<typeof runDoctor>>) => report.findings.map((item) => item.code);
const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");
const readJson = async (project: string, file: string) => JSON.parse(await read(project, file));

const redis = () => flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } });

let later: Promise<string> | undefined;

/**
 * Today's templates as a later Praxis version might ship them: a copy of the
 * real templates in which server.express's tsconfig.json gained an option. Copied once for the file (the agent files read the module
 * folders, so links would not do).
 */
function laterTemplates(): Promise<string> {
  later ??= (async () => {
    const root = path.join(await mkdtemp(path.join(os.tmpdir(), "praxis-templates-")), "templates");
    await cp(templatesRoot, root, { recursive: true });
    const tsconfig = path.join(root, "server.express/files/typescript/tsconfig.json");
    const value = JSON.parse(await readFile(tsconfig, "utf8"));
    value.compilerOptions.noPropertyAccessFromIndexSignature = true;
    await writeFile(tsconfig, `${JSON.stringify(value, null, 2)}\n`);
    return root;
  })();
  return later;
}

afterAll(async () => {
  if (later) await rm(path.dirname(await later), { recursive: true, force: true });
});

describe("fingerprints written at generation", () => {
  it("records the SHA-256 of every file but the provenance files, and their digest in the record", async () => {
    const project = await generate(redis());
    const record = await readJson(project, "praxis.config.json");
    const text = await readFile(path.join(project, FINGERPRINTS_FILE));
    expect(record.fingerprints).toBe(`sha256:${sha(text)}`);
    const fingerprints = JSON.parse(text.toString("utf8"));
    expect(fingerprints.praxisVersion).toBe(VERSION);
    const tree = await readTree(project);
    const expected = Object.fromEntries(
      [...tree].filter(([file]) => file !== "praxis.config.json" && file !== FINGERPRINTS_FILE)
        .map(([file, value]) => [file, `sha256:${sha(value.contents)}`]),
    );
    expect(fingerprints.files).toEqual(expected);
    expect(Object.keys(fingerprints.files)).toEqual(Object.keys(fingerprints.files).sort());
    expect((await readFingerprints(project, record)).status).toBe("valid");
  });

  it("writes each digest as sha256:<hex>, so a default-rules secret scan does not read it as an API key", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } }));
    const text = await read(project, FINGERPRINTS_FILE);
    const values = Object.values(JSON.parse(text).files) as string[];
    expect(values.length).toBeGreaterThan(20);
    for (const value of values) expect(value).toMatch(/^sha256:[0-9a-f]{64}$/);
    // gitleaks's generic-api-key needs 10+ of [\w.=-] right after the separator; "sha256" then ":" is 6.
    expect(text).not.toMatch(/": "[0-9a-f]{10,}/);
  });

  it("reads the bare-hex format of earlier versions; doctor reports it and --fix rewrites it", async () => {
    const project = await generate(redis());
    const recordPath = path.join(project, "praxis.config.json");
    const legacy = (await read(project, FINGERPRINTS_FILE)).replace(/"sha256:([0-9a-f]{64})"/g, '"$1"');
    await writeFile(path.join(project, FINGERPRINTS_FILE), legacy);
    const record = await readJson(project, "praxis.config.json");
    record.fingerprints = `sha256:${sha(legacy)}`;
    await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    const state = await readFingerprints(project, record);
    expect(state.status).toBe("valid");
    if (state.status === "valid") {
      expect(state.fingerprints.legacyFormat).toBe(true);
      expect(Object.values(state.fingerprints.files).every((value) => value === null || /^[0-9a-f]{64}$/.test(value))).toBe(true);
    }
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.ok).toBe(true);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "fingerprints-format", severity: "info" }));
    const fixed = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(fixed.fixes).toContainEqual(expect.objectContaining({ id: "fingerprints-format", status: "applied" }));
    const rewritten = await read(project, FINGERPRINTS_FILE);
    expect(rewritten).toBe(legacy.replace(/": "([0-9a-f]{64})"/g, '": "sha256:$1"'));
    expect((await readJson(project, "praxis.config.json")).fingerprints).toBe(`sha256:${sha(rewritten)}`);
    const again = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(codes(again)).not.toContain("fingerprints-format");
    expect(again.fixes).toEqual([]);
  });

  it("is deterministic: the same config gives the same fingerprints and record", async () => {
    const first = await generate(redis());
    const second = await generate(redis());
    expect(await read(second, FINGERPRINTS_FILE)).toBe(await read(first, FINGERPRINTS_FILE));
    expect(await read(second, "praxis.config.json")).toBe(await read(first, "praxis.config.json"));
  });
});

describe("doctor and diff with fingerprints, run by another Praxis version", () => {
  it("tell the project's edits, template changes and real problems apart", async () => {
    const project = await generate(redis());
    const later = await laterTemplates();
    const run = { cwd: project, praxisVersion: "10.0.0", templatesRoot: later };

    // Untouched: the template change is an upgrade, not drift, and nothing fails even with --strict.
    let report = await runDoctor({ ...run, strict: true });
    expect(report.fingerprints).toBe("valid");
    expect(report.ok).toBe(true);
    expect(codes(report)).toEqual(["version-older", "upgrade-available"]);
    expect(report.findings[0].message).toContain("fingerprints keep this check exact");
    expect(report.findings[1].details).toContainEqual(expect.objectContaining({ code: "template-changed", file: "tsconfig.json" }));

    let diff = await runDiff(run);
    expect(diff.entries).toEqual([]);
    expect(diff.upgrades.map((entry) => entry.path)).toEqual(["tsconfig.json"]);
    expect(diff.upgrades[0].patch).toContain("+    \"noPropertyAccessFromIndexSignature\": true");
    expect(diff.upgrades[0].patch).toContain("--- project/tsconfig.json");
    expect(diff.versionNote).toContain("fingerprints separate");

    // A user edit is a note; a removed anchor in a file the templates did not change is an exact error.
    await writeFile(path.join(project, "README.md"), "# Mine\n");
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("// @praxis:middleware", "// middleware"));
    report = await runDoctor(run);
    expect(report.ok).toBe(false);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "anchor-missing", severity: "error", file: "src/server.ts" }));
    expect(codes(report)).not.toContain("foundation-changed");
    const edited = report.findings.find((item) => item.code === "files-edited");
    expect(edited?.details?.map((item) => item.file)).toEqual(["README.md", "src/server.ts"]);
    diff = await runDiff(run);
    expect(diff.entries.map((entry) => entry.path)).toEqual(["README.md", "src/server.ts"]);
    expect(diff.upgrades.map((entry) => entry.path)).toEqual(["tsconfig.json"]);

    // A file both the project and the templates changed is the one ambiguous case.
    await writeFile(path.join(project, "tsconfig.json"), "{}\n");
    report = await runDoctor(run);
    expect(report.findings.find((item) => item.code === "upgrade-available")?.message).toContain("tsconfig.json");
    diff = await runDiff(run);
    expect(diff.entries.find((entry) => entry.path === "tsconfig.json")).toMatchObject({ templateChanged: true });
  });

  it("fall back to comparing with today's templates, with the exact npx command, when fingerprints are missing", async () => {
    const project = await generate(redis());
    await withoutFingerprints(project);
    const later = await laterTemplates();
    const run = { cwd: project, praxisVersion: "10.0.0", templatesRoot: later };
    const report = await runDoctor(run);
    expect(report.fingerprints).toBe("missing");
    expect(report.findings.find((item) => item.code === "version-older")?.message).toContain(`npx praxiflow@${VERSION} doctor`);
    expect(codes(report)).toContain("fingerprints-missing");
    const diff = await runDiff(run);
    expect(diff.entries.map((entry) => entry.path)).toEqual(["tsconfig.json"]);
    expect(diff.upgrades).toEqual([]);
    expect(diff.versionNote).toContain(`npx praxiflow@${VERSION} diff`);
  });

  it("do not trust fingerprints that no longer match the record, and doctor --fix records them again", async () => {
    const project = await generate(redis());
    const file = path.join(project, FINGERPRINTS_FILE);
    const fingerprints = JSON.parse(await readFile(file, "utf8"));
    fingerprints.files["README.md"] = sha("something else");
    await writeFile(file, `${JSON.stringify(fingerprints, null, 2)}\n`);
    let report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.fingerprints).toBe("invalid");
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "fingerprints-invalid", severity: "warning" }));
    expect(report.fixes).toEqual([expect.objectContaining({ id: "fingerprints", action: "record", status: "planned" })]);

    report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true, strict: true });
    expect(report.fixed).toBe(true);
    expect(report.fingerprints).toBe("valid");
    expect(report.ok).toBe(true);
    // Same version: today's foundation is exactly what Praxis wrote.
    expect(await read(project, FINGERPRINTS_FILE)).toBe(await read(await generate(redis()), FINGERPRINTS_FILE));
  });
});

describe("add keeps the fingerprints current", () => {
  it("leaves an untouched project with the fingerprints create writes today, and its decision records fingerprinted", async () => {
    const project = await generate(flowConfig());
    await addModule("cache.redis", { cwd: project, praxisVersion: VERSION, install: false });
    const fresh = await generate(redis());
    const ours = JSON.parse(await read(project, FINGERPRINTS_FILE)).files as Record<string, string>;
    const theirs = JSON.parse(await read(fresh, FINGERPRINTS_FILE)).files as Record<string, string>;
    // 0001 keeps the fingerprint of the file as generated; the change record is new.
    const record = "docs/decisions/0002-add-cache-redis.md";
    expect(ours[record]).toBe(`sha256:${sha(await readFile(path.join(project, record)))}`);
    expect(ours["docs/decisions/0001-architecture.md"]).toBe(`sha256:${sha(await readFile(path.join(project, "docs/decisions/0001-architecture.md")))}`);
    for (const file of [record, "docs/decisions/0001-architecture.md"]) {
      delete ours[file];
      delete theirs[file];
    }
    expect(ours).toEqual(theirs);
    const [left, right] = [await readJson(project, "praxis.config.json"), await readJson(fresh, "praxis.config.json")];
    delete left.fingerprints;
    delete right.fingerprints;
    expect(left).toEqual(right);
    expect((await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true })).ok).toBe(true);
  });

  it("keeps an edited file edited, and a Praxis file wired at its anchors unedited", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    await writeFile(server, `${await readFile(server, "utf8")}\n// my change\n`);
    const result = await addModule("cache.redis", { cwd: project, praxisVersion: VERSION, install: false });
    expect(result.changes).toContainEqual({ path: "src/server.ts", action: "update", method: "anchors" });
    expect(result.changes).toContainEqual({ path: FINGERPRINTS_FILE, action: "update", method: "record" });
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
    expect(report.ok).toBe(true);
    expect(report.findings.find((item) => item.code === "files-edited")?.details?.map((item) => item.file)).toEqual(["src/server.ts"]);

    // Another version's add: an unedited file that gets the wiring stays Praxis's.
    const other = await generate(flowConfig());
    const later = await laterTemplates();
    await addModule("cache.redis", { cwd: other, praxisVersion: "10.0.0", templatesRoot: later, install: false });
    const after = await runDoctor({ cwd: other, praxisVersion: "10.0.0", templatesRoot: later, strict: true });
    expect(after.ok).toBe(true);
    expect(codes(after)).not.toContain("files-edited");
  });
});

describe("files missing because the template is newer", () => {
  /** An Express backend as Praxis wrote it before #117: no OpenAPI file, test or yaml dependency. */
  async function beforeOpenApi(): Promise<string> {
    const project = await generate(flowConfig());
    await rm(path.join(project, "openapi"), { recursive: true });
    await rm(path.join(project, "test/contract/openapi.test.ts"));
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    delete packageJson.devDependencies.yaml;
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
    return project;
  }

  it("doctor --fix creates them and their dependencies, never over an existing file, so add works again", async () => {
    const project = await beforeOpenApi();
    await withoutFingerprints(project, { praxisVersion: "1.4.5" });
    await writeFile(path.join(project, "test/contract/openapi.test.ts"), "// mine\n");
    // JWT auth adds its routes to the OpenAPI contract, so it needs the file.
    const blocked = await addModule("auth.jwt", { cwd: project, praxisVersion: VERSION, install: false }).catch((error) => error);
    expect(String(blocked)).toContain("openapi/openapi.yaml");

    let report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.fixes.map((item) => `${item.status} ${item.action} ${item.file}`)).toEqual([
      "planned create openapi/openapi.yaml",
      "planned json-set package.json",
      "planned record praxis.fingerprints.json",
    ]);
    expect(report.fixes[1].detail).toMatch(/Add yaml@[\d.]+, which the new files need .* Run npm install afterwards/);

    report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(report.fixed).toBe(true);
    const fresh = await generate(flowConfig());
    expect(await read(project, "openapi/openapi.yaml")).toBe(await read(fresh, "openapi/openapi.yaml"));
    // An existing file is never overwritten.
    expect(await read(project, "test/contract/openapi.test.ts")).toBe("// mine\n");
    expect((await readJson(project, "package.json")).devDependencies.yaml)
      .toBe((await readJson(fresh, "package.json")).devDependencies.yaml);
    expect(report.findings.filter((item) => item.severity === "error")).toEqual([]);

    const added = await addModule("auth.jwt", { cwd: project, praxisVersion: VERSION, install: false });
    expect(added.status).toBe("added");
    expect(await read(project, "openapi/openapi.yaml")).toContain("/api/v1/auth/register");
  });

  it("with fingerprints, creates only files Praxis never wrote for the project; a deleted one stays an error", async () => {
    const project = await generate(flowConfig());
    const prints = JSON.parse(await read(project, FINGERPRINTS_FILE));
    // Recorded as if written before the OpenAPI file existed.
    delete prints.files["openapi/openapi.yaml"];
    const text = `${JSON.stringify(prints, null, 2)}\n`;
    await writeFile(path.join(project, FINGERPRINTS_FILE), text);
    const record = await readJson(project, "praxis.config.json");
    record.fingerprints = `sha256:${sha(text)}`;
    await writeFile(path.join(project, "praxis.config.json"), `${JSON.stringify(record, null, 2)}\n`);
    await rm(path.join(project, "openapi"), { recursive: true });
    await rm(path.join(project, "test/health/health.test.ts"));

    const report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.fixes.map((item) => `${item.action} ${item.file}`)).toEqual(["create openapi/openapi.yaml"]);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "file-missing", severity: "error", file: "test/health/health.test.ts" }));
    expect(report.findings.find((item) => item.code === "upgrade-available")?.message).toContain("openapi/openapi.yaml");

    const fixed = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(existsSync(path.join(project, "openapi/openapi.yaml"))).toBe(true);
    expect(existsSync(path.join(project, "test/health/health.test.ts"))).toBe(false);
    expect(fixed.fingerprints).toBe("valid");
    expect(codes(fixed)).not.toContain("upgrade-available");
  });

  it("--ignore keeps a file removed on purpose from coming back", async () => {
    const project = await beforeOpenApi();
    await withoutFingerprints(project, { praxisVersion: "1.4.5" });
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true, ignore: ["openapi/", "test/contract/openapi.test.ts"] });
    expect(report.fixes.map((item) => item.action)).toEqual(["record"]);
    expect(existsSync(path.join(project, "openapi/openapi.yaml"))).toBe(false);
  });
});

describe("a project Praxis did not write", () => {
  /** A small Express API with flat routes, and a praxis.config.json somebody added. */
  async function flatApi(record: Record<string, unknown> = {}): Promise<string> {
    const root = await scratch();
    const files: Record<string, string> = {
      "package.json": JSON.stringify({ name: "flat", type: "module", scripts: { start: "node dist/index.js" }, dependencies: { express: "5.1.0", "@prisma/client": "7.0.0" } }),
      "tsconfig.json": '{ "compilerOptions": { "strict": true } }\n',
      ".gitignore": "node_modules\n",
      "README.md": "# Flat\n",
      ".env.example": "DATABASE_URL=\n",
      Dockerfile: "FROM node:24\n",
      "src/index.ts": 'import express from "express";\nexpress().listen(3000);\n',
      "prisma/schema.prisma": 'datasource db {\n  provider = "postgresql"\n}\n',
      "prisma/migrations/20260101000000_init/migration.sql": "create table users (id int);\n",
      "praxis.config.json": JSON.stringify({
        schemaVersion: 4, name: "flat", shape: "backend",
        backend: { architecture: "server", stack: "express", auth: { provider: "none" }, capabilities: { requested: [] } },
        packageManager: "npm", ...record,
      }),
    };
    for (const [file, contents] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), contents);
    }
    return root;
  }

  it.each([
    ["without a praxisVersion", {}],
    ["with one from an older release", { praxisVersion: "2.0.0" }],
    ["with the running one", { praxisVersion: VERSION }],
  ])("doctor --fix adds nothing to it and fails (%s)", async (_label, record) => {
    const root = await flatApi(record);
    const before = await readTree(root);
    for (const options of [{}, { fix: true }, { fix: true, force: true }]) {
      const report = await runDoctor({ cwd: root, praxisVersion: VERSION, ...options });
      expect(report).toMatchObject({ ok: false, fixed: false, fixes: [] });
      expect(report.findings.filter((item) => item.severity === "error")).toEqual([expect.objectContaining({
        code: "not-adopted",
        message: expect.stringMatching(/Praxis did not write this one: it has \d+ of the \d+ files server\.express writes/),
      })]);
    }
    expect(await readTree(root)).toEqual(before);
  });

  it("is not taken for an adopted one because a file mentions Praxis", async () => {
    const root = await flatApi();
    await writeFile(path.join(root, "README.md"), "# Flat\n\nWe may move this to Praxis.\n");
    const report = await runDoctor({ cwd: root, praxisVersion: VERSION, fix: true });
    expect(codes(report)).toContain("not-adopted");
    expect(report.fixed).toBe(false);
  });
});

describe("a 1.x server with an older layout", () => {
  it("is recognised as 1.4.4 wrote Express: src/lib with shutdown.ts and no env.ts", async () => {
    const project = await oldProject("express-postgres");
    await rename(path.join(project, "src/lib/env.ts"), path.join(project, "src/lib/shutdown.ts"));
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(codes(report)).toContain("express-layout-1x");
    expect(report.fixes.filter((item) => item.action === "create")).toEqual([]);
  });

  it("keeps its files: doctor --fix repairs known defects and records fingerprints, and adds none of today's files", async () => {
    const project = await oldProject("express-postgres");
    for (const folder of ["src/lib", "src/http", "src/modules", "src/config", "test", "openapi", "docs"]) await rm(path.join(project, folder), { recursive: true, force: true });
    for (const file of ["src/app.ts", "src/server.ts", "vitest.config.ts", "eslint.config.mjs", ".prettierignore", ".prettierrc.json", "tsconfig.build.json"]) await rm(path.join(project, file), { force: true });
    const before = [...(await readTree(project)).keys()];
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(codes(report)).not.toContain("known-defect");
    expect(report.fixes.filter((item) => item.action === "create")).toEqual([]);
    expect(report.fixes.find((item) => item.id === "F1")).toMatchObject({ status: "applied" });
    const after = [...(await readTree(project)).keys()];
    expect(after.filter((file) => !before.includes(file))).toEqual(["praxis.fingerprints.json"]);
    // With the fingerprints recorded it is still the older layout.
    const again = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(codes(again)).toContain("layout-older");
    expect(again).toMatchObject({ fixed: false, fixes: [] });
  });
});

describe("a project from Praxis 1.4.4 (no praxisVersion, modules or fingerprints)", () => {
  it("doctor lists the fixes without writing; doctor --fix applies them and records the provenance", async () => {
    const project = await oldProject("express-postgres");
    const before = await readTree(project);
    let report = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(report.ok).toBe(false);
    expect(report.fingerprints).toBe("missing");
    expect(report.findings).toContainEqual(expect.objectContaining({
      code: "known-defect", module: "database.postgres", fix: expect.stringContaining("praxiflow doctor --fix"),
    }));
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "version-unknown", severity: "warning" }));
    expect(report.fixes.map((item) => `${item.status} ${item.action} ${item.file}`)).toEqual([
      "planned delete prisma.config.ts",
      "planned patch prisma/schema.prisma",
      "planned json-set package.json",
      "planned record praxis.fingerprints.json",
    ]);
    // Without --fix nothing is written.
    expect(await readTree(project)).toEqual(before);

    report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(report.fixed).toBe(true);
    expect(report.fixes.every((item) => item.status === "applied")).toBe(true);
    expect(report.ok).toBe(true);
    expect(codes(report)).not.toContain("known-defect");
    expect(report.fingerprints).toBe("valid");
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "version-unknown", severity: "info" }));

    expect(existsSync(path.join(project, "prisma.config.ts"))).toBe(false);
    // The datasource gets its url back, as the F1 repair states it.
    const old = await readFile(path.join(__dirname, "fixtures/praxis-1.4.4/express-postgres.schema.prisma"), "utf8");
    expect(await read(project, "prisma/schema.prisma")).toBe(old.replace(
      "datasource db {\n  provider = \"postgresql\"\n}",
      "datasource db {\n  provider = \"postgresql\"\n  url      = env(\"DATABASE_URL\")\n}",
    ));
    expect((await readJson(project, "package.json")).scripts.postinstall).toBe("prisma generate");
    const record = await readJson(project, "praxis.config.json");
    // doctor --fix records the provenance in today's form: schema version 4.
    expect(record).toMatchObject({ schemaVersion: 4, name: "shop", shape: "backend", modules: expect.arrayContaining(["database.postgres"]) });
    expect(record.fingerprints).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(record).not.toHaveProperty("praxisVersion");
    expect(record).not.toHaveProperty("installDependencies");

    // Later runs are exact and clean but for the 1.x layout note, and --fix has nothing left to do.
    const again = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true, strict: true });
    expect(again.findings.filter((item) => item.severity !== "info").map((item) => item.code)).toEqual(["express-layout-1x"]);
    expect(again.summary.errors).toBe(0);
    expect(again.fixed).toBe(false);
    expect(again.fixes).toEqual([]);
  });

  it("leaves an edited file alone unless --force, and never overwrites a value the project set", async () => {
    const project = await oldProject("express-postgres");
    const schema = path.join(project, "prisma/schema.prisma");
    const edited = `${await readFile(schema, "utf8")}\nmodel Order {\n  id String @id\n}\n`;
    await writeFile(schema, edited);
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    packageJson.scripts.postinstall = "node scripts/setup.js";
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    let report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    // F1 is fixed whole or not at all, so prisma.config.ts stays too.
    expect(report.fixes.map((item) => `${item.status} ${item.file}`)).toEqual([
      "skipped prisma.config.ts",
      "skipped prisma/schema.prisma",
      "skipped package.json",
      "applied praxis.fingerprints.json",
    ]);
    expect(report.fixes[0].detail).toContain("fixed whole or not at all");
    expect(report.fixes[1].detail).toContain("--force");
    expect(report.fixes[2].detail).toContain("--force replaces it");
    expect(existsSync(path.join(project, "prisma.config.ts"))).toBe(true);
    expect(await readFile(schema, "utf8")).toBe(edited);
    expect((await readJson(project, "package.json")).scripts.postinstall).toBe("node scripts/setup.js");
    expect(codes(report)).toContain("known-defect");

    report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true, force: true });
    expect(report.fixes.map((item) => `${item.status} ${item.file}`)).toEqual([
      "applied prisma.config.ts",
      "applied prisma/schema.prisma",
      "applied package.json",
    ]);
    expect(codes(report)).not.toContain("known-defect");
    expect(await readFile(schema, "utf8")).toContain('url      = env("DATABASE_URL")');
    expect(await readFile(schema, "utf8")).toContain("model Order");
    expect((await readJson(project, "package.json")).scripts.postinstall).toBe("prisma generate");
  });

  it("fixes F2 in a Django project only with --force, since its settings differ from project to project", async () => {
    const project = await oldProject("django");
    let report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true });
    expect(report.fixes.find((item) => item.id === "F2")).toMatchObject({
      status: "skipped", file: "config/settings/base.py", detail: expect.stringContaining("cannot tell whether it was edited"),
    });
    expect(codes(report)).toContain("known-defect");
    expect(report.fingerprints).toBe("valid");

    report = await runDoctor({ cwd: project, praxisVersion: VERSION, fix: true, force: true });
    expect(report.fixes).toEqual([expect.objectContaining({ id: "F2", status: "applied" })]);
    expect(codes(report)).not.toContain("known-defect");
    expect(await read(project, "config/settings/base.py")).not.toContain("CONN_MAX_AGE\": 60");
  });

  it("diff tells the project to record fingerprints", async () => {
    const project = await oldProject("express-postgres");
    const diff = await runDiff({ cwd: project, praxisVersion: VERSION });
    expect(diff.fingerprints).toBe("missing");
    expect(diff.versionNote).toContain("praxiflow doctor --fix records fingerprints");
    await rm(path.join(project, "prisma.config.ts"));
  });
});
