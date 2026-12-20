import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readConfigFile } from "../../src/config/load";
import { toConfigRecord } from "../../src/config/record";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig, validateConfig } from "../../src/config/schema";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("praxis.config.json provenance", () => {
  it("records the resolved module list after the choices", () => {
    const config = quickConfig("acme");
    const record = toConfigRecord(config, "1.2.3");
    expect(record.praxisVersion).toBe("1.2.3");
    expect(record.modules).toEqual(resolveModules(config));
    expect(Object.keys(record).at(-1)).toBe("modules");
    expect(record).not.toHaveProperty("installDependencies");
  });

  it("accepts a record with modules and rejects malformed ones", () => {
    const record = toConfigRecord(quickConfig("acme"), "1.2.3");
    expect(() => validateConfig(record)).not.toThrow();
    expect(() => validateConfig({ ...record, modules: "backend.express" })).toThrow(/modules must be a list/);
    expect(() => validateConfig({ ...record, modules: ["../escape"] })).toThrow(/modules must be a list/);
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

    await writeFile(file, JSON.stringify({ ...record, modules: ["base.workspace", "frontend.next", "legacy.module"] }));
    const notes = (await readConfigFile(file, "1.2.3")).notes;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("adds styling.tailwind-shadcn");
    expect(notes[0]).toContain("drops legacy.module");
  });
});
