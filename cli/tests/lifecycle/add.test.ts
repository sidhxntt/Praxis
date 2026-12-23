import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addModule, AddConflictError } from "../../src/lifecycle/add";
import { addModuleToConfig } from "../../src/lifecycle/modules";
import { readTree } from "../../src/lifecycle/tree";
import { cleanupScratch, decisionRecords, flowConfig, generate, proConfig, scratch, VERSION, withoutDecisionHistory } from "./helpers";

afterEach(cleanupScratch);

const options = { praxisVersion: VERSION, install: false };

async function treeText(root: string): Promise<Record<string, string>> {
  const tree = await readTree(root);
  return Object.fromEntries([...tree].map(([file, value]) => [file, `${value.executable ? "x" : "-"}${value.contents.toString("utf8")}`]));
}

describe("praxiflow add", () => {
  it("makes an untouched project byte-identical to one created with the module, apart from the decision history", async () => {
    const project = await generate(flowConfig());
    const generated = await decisionRecords(project);
    const result = await addModule("cache.redis", { ...options, cwd: project });

    expect(result.status).toBe("added");
    expect(result.addedModules).toEqual(["cache.redis"]);
    expect(result.environment).toEqual([{ file: ".env.example", keys: ["REDIS_CONNECT_TIMEOUT_MS", "REDIS_URL"] }]);
    const expected = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));
    // 0001 stays as generated; the change is the next record (spec 10.6).
    const records = await decisionRecords(project);
    expect(Object.keys(records)).toEqual(["0001-architecture.md", "0002-add-cache-redis.md"]);
    expect(records["0001-architecture.md"]).toBe(generated["0001-architecture.md"]);
    expect(records["0002-add-cache-redis.md"]).toContain("- Capabilities gained: `redis-cache`");
    expect(result.changes).toContainEqual({ path: "docs/decisions/0002-add-cache-redis.md", action: "create", method: "record" });
  });

  it("wires into edited files at the @praxis: anchors and keeps the edits", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    const edited = (await readFile(server, "utf8")).replace(
      "  // @praxis:middleware",
      "  // @praxis:middleware\n  middleware.push((_request, response, next) => { response.setHeader(\"X-Orders\", \"1\"); next(); });",
    );
    await writeFile(server, edited);
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    packageJson.dependencies.zod = "4.0.0";
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

    const result = await addModule("redis", { ...options, cwd: path.join(project, "src") });

    const after = await readFile(server, "utf8");
    expect(after).toContain("X-Orders");
    expect(after).toContain("import { createCache, redisRateLimitStore } from \"./platform/cache.js\";");
    expect(after).toContain("lifecycle.register(createCache(config.redis, logger));");
    expect(after.match(/\/\/ @praxis:middleware/g)).toHaveLength(1);
    const updated = JSON.parse(await readFile(packagePath, "utf8"));
    expect(updated.dependencies).toMatchObject({ zod: "4.0.0", redis: expect.any(String) });
    expect(result.changes).toContainEqual({ path: "src/server.ts", action: "update", method: "anchors" });
    expect(result.changes).toContainEqual({ path: "src/platform/cache.ts", action: "create", method: "foundation" });
    const record = JSON.parse(await readFile(path.join(project, "praxis.config.json"), "utf8"));
    // Schema version 4: the cache is the redis-cache capability.
    expect(record.schemaVersion).toBe(4);
    expect(record.backend.capabilities.requested).toEqual(["redis-cache"]);
    expect(record.praxisVersion).toBe(VERSION);
  });

  it("refuses a removed anchor and leaves the project unchanged", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    await writeFile(server, (await readFile(server, "utf8")).replace("  // @praxis:platform\n", "\n"));
    const before = await treeText(project);

    const failure = addModule("cache.redis", { ...options, cwd: project });
    await expect(failure).rejects.toBeInstanceOf(AddConflictError);
    await expect(failure).rejects.toThrow(/was not changed[\s\S]*patch target not found in "src\/server.ts"/);
    expect(await treeText(project)).toEqual(before);
    expect((await readdir(path.dirname(project))).filter((name) => name.includes(".praxis-"))).toEqual([]);
  });

  it("skips a documentation patch whose target a rewritten README no longer has", async () => {
    const project = await generate(flowConfig());
    await writeFile(path.join(project, "README.md"), "# app\n\nOur own README.\n");
    const result = await addModule("cache.redis", { ...options, cwd: project });
    expect(await readFile(path.join(project, "README.md"), "utf8")).toBe("# app\n\nOur own README.\n");
    expect(result.notes.join("\n")).toMatch(/README.md was rewritten after generation[\s\S]*cache.redis/);
    expect(await readFile(path.join(project, "src/server.ts"), "utf8")).toContain("createCache(config.redis, logger)");
  });

  it("refuses an ambiguous anchor", async () => {
    const project = await generate(flowConfig());
    const server = path.join(project, "src/server.ts");
    const contents = await readFile(server, "utf8");
    await writeFile(server, `${contents}\n// @praxis:imports\n`);
    await expect(addModule("cache.redis", { ...options, cwd: project }))
      .rejects.toThrow(/patch target is ambiguous in "src\/server.ts" \(module cache.redis\): 2 matches/);
  });

  it("refuses a dependency conflict, as create does", async () => {
    const project = await generate(flowConfig());
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    packageJson.dependencies.redis = "1.0.0";
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
    await expect(addModule("cache.redis", { ...options, cwd: project }))
      .rejects.toThrow(/package conflict in "package.json": dependencies.redis/);
  });

  it("applies compatibility rules and refuses to replace a module", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "postgres", auth: "clerk", cache: "redis" } }));
    await expect(addModule("auth.self-hosted", { ...options, cwd: project }))
      .rejects.toThrow(/already uses auth.clerk/);
    await expect(addModule("frontend.next", { ...options, cwd: project }))
      .rejects.toThrow(/part of the project type/);
    await expect(addModule("server.django", { ...options, cwd: project }))
      .rejects.toThrow(/part of the project's architecture/);
    // MongoDB and Memcached are read from 1.x projects but no longer added (F2, F3).
    await expect(addModule("cache.memcached", { ...options, cwd: project }))
      .rejects.toThrow("Memcached is no longer offered in Praxis 2.0");
    await expect(addModule("database.mongo", { ...options, cwd: project }))
      .rejects.toThrow("MongoDB is no longer offered in Praxis 2.0");
    await expect(addModule("auth.social", { ...options, cwd: project }))
      .rejects.toThrow(/auth.social is part of Clerk/);
    await expect(addModule("auth.fine-grained", { ...options, cwd: project }))
      .rejects.toThrow(/needs JWT auth: add auth.jwt first/);
    await expect(addModule("capability.edge-protection", { ...options, cwd: project }))
      .rejects.toThrow(/implies Terraform, which needs a cloud/);
    await expect(addModule("capability.nginx", { ...options, cwd: project, cloud: "aws" }))
      .rejects.toThrow(/--cloud is only used when Terraform is part of the project/);
    // The 2.0 module IDs are accepted as aliases of the ones this project was composed from.
    await expect(addModule("capability.redis-cache", { ...options, cwd: project }))
      .resolves.toMatchObject({ status: "already-present" });
    await expect(addModule("database.postgres", { ...options, cwd: project }))
      .resolves.toMatchObject({ status: "already-present" });
  });

  it.each([
    ["frontend", { projectType: "frontend", frontend: { framework: "angular", styling: "tailwind-shadcn" }, backend: undefined, packageManager: "npm" }],
    ["fullstack", { projectType: "fullstack", frontend: { framework: "next", styling: "tailwind-shadcn" }, packageManager: "pnpm", deployment: ["docker"] }],
  ])("adds deployment.netlify to a %s project, byte-identical to create but for decision record 0001", async (_layout, overrides) => {
    const base = flowConfig(overrides as Record<string, unknown>);
    const project = await generate(base);
    const result = await addModule("deployment.netlify", { ...options, cwd: project });

    expect(result.status).toBe("added");
    expect(result.addedModules).toEqual(["deployment.netlify"]);
    expect(result.changes).toContainEqual(expect.objectContaining({ path: "netlify.toml", action: "create" }));
    const expected = await generate(flowConfig({ ...overrides, deployment: [...base.deployment, "netlify"] } as Record<string, unknown>));
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));
    // A deployment target leaves praxis.architecture.json as it is: no decision record.
    expect(Object.keys(await decisionRecords(project)).filter((name) => name !== "0001-architecture.md")).toEqual([]);
    const record = JSON.parse(await readFile(path.join(project, "praxis.config.json"), "utf8"));
    expect(record.frontend.deployment).toContain("netlify");
    await expect(addModule("deployment.netlify", { ...options, cwd: project }))
      .resolves.toMatchObject({ status: "already-present" });
  });

  it("refuses deployment.netlify for a backend-only project, as create does", async () => {
    const project = await generate(flowConfig());
    const before = await treeText(project);
    await expect(addModule("deployment.netlify", { ...options, cwd: project }))
      .rejects.toThrow("netlify requires a frontend project");
    expect(await treeText(project)).toEqual(before);
  });

  it("adds a database next to Docker: unedited files that lose a variant take the new foundation", async () => {
    const config = flowConfig({ deployment: ["docker"], backend: { framework: "express", database: "none", auth: "none", cache: "redis" } });
    const project = await generate(config);
    await addModule("database.postgres", { ...options, cwd: project });
    await addModule("auth.self-hosted", { ...options, cwd: project });
    const expected = await generate(flowConfig({
      deployment: ["docker"],
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
    }));
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));
  });

  it("dry run reports and writes nothing", async () => {
    const project = await generate(flowConfig());
    const before = await treeText(project);
    const result = await addModule("cache.redis", { ...options, cwd: project, dryRun: true });
    expect(result.status).toBe("dry-run");
    expect(result.changes.map((item) => item.path)).toContain("src/platform/cache.ts");
    expect(await treeText(project)).toEqual(before);
  });

  it("runs the install command after the swap and checks the tool first", async () => {
    const project = await generate(flowConfig());
    const runCommand = vi.fn(async () => undefined);
    await addModule("cache.redis", { praxisVersion: VERSION, cwd: project, runCommand });
    expect(runCommand).toHaveBeenCalledWith("npm", ["install"], project);

    const other = await generate(flowConfig({ name: "other" }));
    await expect(addModule("cache.redis", { praxisVersion: VERSION, cwd: other, findExecutable: () => undefined }))
      .rejects.toThrow(/Nothing was changed because npm is missing/);
  });

  it("adds a Pro capability with its implications and matches create, apart from the decision history", async () => {
    const project = await generate(proConfig("go-gin", ["sentry"]));
    const generated = await decisionRecords(project);
    const result = await addModule("background-jobs", { ...options, cwd: project });
    expect(result.module).toBe("pro.capability.background-jobs");
    expect(result.addedModules).toEqual(expect.arrayContaining(["pro.capability.background-jobs", "pro.capability.redis-cache"]));
    const expected = await generate(proConfig("go-gin", ["sentry", "background-jobs"]));
    expect(await withoutDecisionHistory(project)).toEqual(await withoutDecisionHistory(expected));
    // Gin has praxis.architecture.json since phase 3: 0001 stays as generated and the change is 0002 (spec 10.6).
    const records = await decisionRecords(project);
    expect(Object.keys(records)).toEqual(["0001-architecture.md", "0002-add-pro-capability-background-jobs.md"]);
    expect(records["0001-architecture.md"]).toBe(generated["0001-architecture.md"]);
  });

  it("adds a capability to an edited Django project through its settings anchors", async () => {
    const project = await generate(proConfig("python-django", []));
    const settings = path.join(project, "config/settings/base.py");
    await writeFile(settings, `${await readFile(settings, "utf8")}\n# team setting\nTEAM = "core"\n`);
    await addModule("jwt-auth", { ...options, cwd: project });
    const after = await readFile(settings, "utf8");
    expect(after).toContain("TEAM = \"core\"");
    expect(after).toContain("rest_framework_simplejwt.token_blacklist");
  });

  it("finds an anchor a formatter re-indented, as go mod tidy does in go.mod", async () => {
    const project = await generate(proConfig("go-gin", []));
    const goMod = path.join(project, "go.mod");
    await writeFile(goMod, (await readFile(goMod, "utf8")).replace("\t// @praxis:dependencies", "// @praxis:dependencies"));
    await addModule("redis-cache", { ...options, cwd: project });
    const after = await readFile(goMod, "utf8");
    expect(after).toContain("\tgithub.com/redis/go-redis/v9");
    expect(after.match(/@praxis:dependencies/g)).toHaveLength(1);
  });

  it("needs a cloud for Terraform", async () => {
    const config = proConfig("go-gin", []);
    expect(() => addModuleToConfig(config, "disaster-recovery")).toThrow(/needs a cloud/);
    const change = addModuleToConfig(config, "disaster-recovery", { cloud: "aws" });
    expect(change.config).toMatchObject({ pro: { cloud: "aws" } });
    expect(addModuleToConfig(config, "pro.terraform.gcp").config).toMatchObject({ pro: { cloud: "gcp" } });
  });

  it("refuses when a file it wires into was deleted", async () => {
    const project = await generate(flowConfig());
    await rm(path.join(project, "src/server.ts"));
    await expect(addModule("cache.redis", { ...options, cwd: project }))
      .rejects.toThrow(/src\/server.ts was deleted from the project/);
  });

  it("fails outside a project", async () => {
    const root = await scratch();
    await expect(addModule("cache.redis", { ...options, cwd: root })).rejects.toThrow(/No praxis.config.json found/);
  });

  it("updates the architecture record and the agent files written from it", async () => {
    const project = await generate(flowConfig());
    const read = (file: string) => readFile(path.join(project, file), "utf8");
    const record = async () => JSON.parse(await read("praxis.architecture.json")) as { capabilities: string[]; praxisVersion: string };
    expect((await record()).capabilities).toEqual([]);
    const decision = await read("docs/decisions/0001-architecture.md");

    const result = await addModule("cache.redis", { ...options, cwd: project });
    for (const file of ["praxis.architecture.json", "AGENTS.md", "ARCHITECTURE.md"]) {
      expect(result.changes).toContainEqual({ path: file, action: "update", method: "foundation" });
    }
    expect((await record()).capabilities).toEqual(["redis-cache"]);
    expect(await read("AGENTS.md")).toContain("`redis-cache`");
    // The decision record keeps the date it was written on.
    const date = /^- Date: (.+)$/m.exec(decision)![1];
    expect(await read("docs/decisions/0001-architecture.md")).toContain(`- Date: ${date}`);
  });
});
