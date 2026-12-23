import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readConfigFile } from "../../src/config/load";
import { toConfigRecord } from "../../src/config/record";
import { resolveModuleIds } from "../../src/config/resolver";
import { quickConfig, validateConfig } from "../../src/config/schema";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("praxis.config.json provenance", () => {
  it("records schema version 4 and the resolved module IDs after the choices", () => {
    const config = quickConfig("acme");
    const record = toConfigRecord(config, "1.2.3");
    expect(record.praxisVersion).toBe("1.2.3");
    expect(record.schemaVersion).toBe(4);
    expect(record.shape).toBe("fullstack");
    expect(record).not.toHaveProperty("projectType");
    expect(record.modules).toEqual(resolveModuleIds(config));
    expect(record.modules).toContain("server.express");
    expect(Object.keys(record).at(-1)).toBe("modules");
    expect(record).not.toHaveProperty("installDependencies");
  });

  it("accepts a record with modules and rejects malformed ones", () => {
    const record = toConfigRecord(quickConfig("acme"), "1.2.3");
    expect(() => validateConfig(record)).not.toThrow();
    expect(() => validateConfig({ ...record, modules: "server.express" })).toThrow("modules must be a list");
    expect(() => validateConfig({ ...record, modules: ["../escape"] })).toThrow(/modules\.0 is malformed: Praxis module IDs/);
    const proRecord = {
      schemaVersion: 3,
      name: "svc",
      projectType: "pro-backend",
      pro: { stack: "go-gin", requestedCapabilities: [], resolvedCapabilities: [] },
      modules: ["pro.core", "pro.gin", "pro.compose"],
    };
    expect(() => validateConfig(proRecord)).not.toThrow();
  });

  it("notes when the recorded modules differ from what this version resolves", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-provenance-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const record = toConfigRecord(quickConfig("acme"), "1.2.3");
    await writeFile(file, JSON.stringify(record));
    expect((await readConfigFile(file, "1.2.3")).notes).toEqual([]);

    await writeFile(file, JSON.stringify({ ...record, modules: ["workspace.fullstack", "frontend.next", "legacy.module"] }));
    const notes = (await readConfigFile(file, "1.2.3")).notes;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("adds server.express");
    expect(notes[0]).toContain("drops legacy.module");
  });

  it("compares a 1.x record's modules with the template modules, ignoring the order", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-provenance-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const { installDependencies: _i, initializeGit: _g, ...intent } = quickConfig("acme");
    const legacy = {
      ...intent,
      praxisVersion: "1.4.6",
      // As 1.4.6 recorded them: the frontend before the backend.
      modules: ["base.workspace", "frontend.next", "styling.tailwind-shadcn", "backend.express", "database.postgres", "auth.self-hosted"],
    };
    await writeFile(file, JSON.stringify(legacy));
    // 2.0 serves Express with server.express, infra.compose and foundation.core instead.
    const [note, ...rest] = (await readConfigFile(file, "1.4.6")).notes;
    expect(rest).toEqual([]);
    expect(note).toContain("adds server.express, infra.compose, foundation.core");
    expect(note).toContain("drops backend.express, database.postgres");
    await writeFile(file, JSON.stringify({ ...legacy, modules: ["base.workspace", "frontend.next", "styling.tailwind-shadcn", "server.express", "auth.self-hosted", "infra.compose", "foundation.core", "foundation.design"] }));
    expect((await readConfigFile(file, "1.4.6")).notes).toEqual([]);
    await writeFile(file, JSON.stringify({ ...legacy, modules: [...legacy.modules, "cache.memcached"] }));
    expect((await readConfigFile(file, "1.4.6")).notes[0]).toContain("cache.memcached");
  });
});
