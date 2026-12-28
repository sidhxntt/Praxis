import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { quickConfig } from "../../src/config/schema";
import { loadConfigFile, readConfigFile } from "../../src/config/load";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("loadConfigFile", () => {
  it("loads and validates a JSON configuration", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    await writeFile(file, JSON.stringify(quickConfig("acme")));
    const {
      installDependencies: _install,
      initializeGit: _git,
      ...intent
    } = quickConfig("acme");
    expect(await loadConfigFile(file)).toEqual(intent);
  });

  it("ignores run-time flags saved by older versions and says so", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    await writeFile(file, JSON.stringify({ ...quickConfig("acme"), installDependencies: false }));
    const { config, notes } = await readConfigFile(file, "9.9.9");
    expect(config).not.toHaveProperty("installDependencies");
    expect(config).not.toHaveProperty("initializeGit");
    expect(notes.join("\n")).toContain('Ignored "installDependencies": false');
    expect(notes.join("\n")).toContain("--no-install");
  });

  it("warns when the file was written by another Praxis version", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const { installDependencies: _i, initializeGit: _g, ...intent } = quickConfig("acme");
    await writeFile(file, JSON.stringify({ ...intent, schemaVersion: 3, praxisVersion: "1.4.2" }));
    expect((await readConfigFile(file, "1.4.2")).notes).toEqual([]);
    expect((await readConfigFile(file, "1.5.0")).notes[0]).toContain("npx praxiflow@1.4.2");
  });

  it("lists the templates for a landing-page style of an earlier version", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const legacy = quickConfig("acme");
    legacy.frontend!.ui = { mode: "template", style: "apple" as never };
    await writeFile(file, JSON.stringify(legacy));
    await expect(loadConfigFile(file)).rejects.toThrow(
      /frontend UI style is unsupported: "apple"\. Praxis 2\.0 replaced every earlier landing-page style\. Valid values: .*\bomni\b/,
    );
  });

  it("reports malformed JSON with the file name", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "broken.json");
    await writeFile(file, "{");
    await expect(loadConfigFile(file)).rejects.toThrow(
      `Unable to load configuration ${file}`,
    );
  });

  it("normalizes schema v1 configurations created before cache selection", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const legacy = { ...quickConfig("acme"), schemaVersion: 1 } as unknown as Record<string, unknown>;
    const { cache: _cache, ...backend } = legacy.backend as Record<
      string,
      unknown
    >;
    legacy.backend = backend;
    await writeFile(file, JSON.stringify(legacy));

    expect((await loadConfigFile(file)).backend?.cache).toBe("none");
  });

  it("normalizes schema v1 configurations created before UI selection", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-config-"));
    roots.push(root);
    const file = path.join(root, "praxis.config.json");
    const legacy = { ...quickConfig("acme"), schemaVersion: 1 } as unknown as Record<string, unknown>;
    const { ui: _ui, ...frontend } = legacy.frontend as Record<string, unknown>;
    legacy.frontend = frontend;
    await writeFile(file, JSON.stringify(legacy));

    expect((await loadConfigFile(file)).frontend?.ui).toEqual({
      mode: "starter",
    });
  });
});
