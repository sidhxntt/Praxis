import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readConfigFile } from "../../src/config/load";
import { mergeConfig, resolvePresetFile, resolvePresetObject } from "../../src/config/preset";

async function workspace(files: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-preset-"));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}

const team = {
  $schema: "https://unpkg.com/praxiflow@1.5.0/schema/praxis.config.schema.json",
  projectType: "pro-backend",
  pro: { stack: "go-gin", requestedCapabilities: ["jwt-auth", "prometheus"] },
};

describe("team presets (extends)", () => {
  it("merges objects key by key and replaces lists and values", () => {
    expect(
      mergeConfig(
        { a: 1, nested: { x: 1, y: [1, 2] }, list: [1] },
        { nested: { y: [3] }, list: [2, 3], b: 2 },
      ),
    ).toEqual({ a: 1, nested: { x: 1, y: [3] }, list: [2, 3], b: 2 });
  });

  it("a service file that sets only its name gets the team's stack", async () => {
    const root = await workspace({
      "team.praxis.json": team,
      "services/orders/praxis.json": { extends: "../../team.praxis.json", name: "orders" },
    });
    const { config, notes } = await readConfigFile(path.join(root, "services/orders/praxis.json"), "1.5.0");
    expect(notes).toEqual([]);
    expect(config).toEqual({
      schemaVersion: 3,
      name: "orders",
      projectType: "pro-backend",
      pro: {
        stack: "go-gin",
        requestedCapabilities: ["jwt-auth", "prometheus"],
        // Left out of the preset, computed from the request.
        resolvedCapabilities: ["jwt-auth", "prometheus"],
      },
    });
  });

  it("lets the service override part of a section and chains presets", async () => {
    const root = await workspace({
      "base.json": {
        schemaVersion: 3,
        projectType: "fullstack",
        language: "typescript",
        frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
        backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
        deployment: ["docker"],
        packageManager: "pnpm",
      },
      "web-team.json": { extends: "./base.json", frontend: { framework: "vite" } },
      "shop.json": { extends: ["./web-team.json"], name: "shop", backend: { cache: "redis" } },
    });
    const { config } = await readConfigFile(path.join(root, "shop.json"), "1.5.0");
    expect(config).toMatchObject({
      name: "shop",
      frontend: { framework: "vite", styling: "tailwind-shadcn" },
      backend: { database: "postgres", cache: "redis" },
      deployment: ["docker"],
      packageManager: "pnpm",
    });
    expect(config).not.toHaveProperty("extends");
    expect(config).not.toHaveProperty("$schema");
  });

  it("names the files in a cycle", async () => {
    const root = await workspace({
      "a.json": { extends: "./b.json" },
      "b.json": { extends: "./a.json" },
    });
    await expect(resolvePresetFile(path.join(root, "a.json"))).rejects.toThrow('"extends" forms a cycle: a.json -> b.json -> a.json');
  });

  it("says which file named a missing preset", async () => {
    const root = await workspace({ "service.json": { extends: "./missing.json", name: "x" } });
    await expect(readConfigFile(path.join(root, "service.json"))).rejects.toThrow(
      /cannot read .*missing\.json \(extended from .*service\.json\): file not found/,
    );
  });

  it("rejects a malformed extends value", async () => {
    await expect(resolvePresetObject({ extends: 3 }, os.tmpdir())).rejects.toThrow('"extends" in the configuration must be a file path or a list of file paths');
  });

  it("still validates the merged result and lists valid values", async () => {
    const root = await workspace({
      "team.json": { ...team, pro: { stack: "rust-axum", requestedCapabilities: [] } },
      "svc.json": { extends: "./team.json", name: "svc" },
    });
    await expect(readConfigFile(path.join(root, "svc.json"))).rejects.toThrow(
      'pro stack is unsupported: "rust-axum". Valid values: python-django, go-gin',
    );
  });

  it("applies the CLI's name and flags on top through prepare", async () => {
    const root = await workspace({ "team.json": team });
    const { config } = await readConfigFile(path.join(root, "team.json"), "1.5.0", {
      prepare: (raw) => ({ ...raw, name: "billing" }),
    });
    expect(config.name).toBe("billing");
  });
});
