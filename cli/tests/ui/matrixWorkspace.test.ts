import { appendFile, cp, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
// @ts-expect-error The authoring scripts are plain ESM without type declarations.
import { assertHoisted, buildKey, hoistedManifest, installWorkspace, TARGETS } from "../../scripts/ui/matrix.mjs";

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))));

async function scratch(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

describe("ui:matrix shares one install without linking node_modules", () => {
  it("merges every project's dependencies into one root manifest", () => {
    const manifest = hoistedManifest([
      { project: "a", manifest: { dependencies: { next: "16.5.2" }, devDependencies: { typescript: "^5.9.3", clsx: "^2" } } },
      { project: "b", manifest: { dependencies: { next: "16.5.2", clsx: "^2" }, devDependencies: { typescript: "^5.9.3" } } },
    ], "root");
    expect(manifest).toEqual({
      name: "root",
      private: true,
      dependencies: { next: "16.5.2", clsx: "^2" },
      devDependencies: { typescript: "^5.9.3" },
    });
  });

  it("refuses projects that disagree on a version instead of picking one", () => {
    expect(() => hoistedManifest([
      { project: "a", manifest: { dependencies: { next: "16.5.2" } } },
      { project: "b", manifest: { devDependencies: { next: "16.4.0" } } },
    ])).toThrow(/next is 16\.5\.2 in a but 16\.4\.0 in b/);
  });

  it("rejects a project with a node_modules symlink or directory", async () => {
    const root = await scratch("praxis-matrix-");
    const shared = path.join(root, "node_modules");
    await mkdir(shared);
    const linked = path.join(root, "linked");
    await mkdir(linked);
    await symlink(shared, path.join(linked, "node_modules"), "junction");
    await expect(assertHoisted(linked)).rejects.toThrow(/symlink/);
    const owned = path.join(root, "owned");
    await mkdir(path.join(owned, "node_modules"), { recursive: true });
    await expect(assertHoisted(owned)).rejects.toThrow(/directory/);
    const clean = path.join(root, "clean");
    await mkdir(clean);
    await expect(assertHoisted(clean)).resolves.toBeUndefined();
  });

  it("installs once in the workspace root and leaves generated projects without node_modules", async () => {
    const root = await scratch("praxis-matrix-");
    const outputs = [];
    for (const style of [undefined, "omni"]) {
      const name = style ? `next-ts-${style}` : "next-ts-starter";
      const output = await generateProject(validateConfig({
        schemaVersion: 3, name, projectType: "frontend", language: "typescript",
        frontend: { framework: "next", styling: "tailwind-shadcn", ui: style ? { mode: "template", style } : { mode: "starter" } },
        deployment: [], packageManager: "npm", installDependencies: false, initializeGit: false,
      }), { cwd: root });
      outputs.push({ name, output });
    }
    const calls: Array<{ executable: string; args: string[]; cwd: string }> = [];
    await installWorkspace(root, outputs, "praxis-ui-next-ts", async (executable: string, args: string[], cwd: string) => {
      calls.push({ executable, args, cwd });
    });
    expect(calls).toEqual([{ executable: "npm", args: ["install", "--no-audit", "--no-fund"], cwd: root }]);
    const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
    expect(manifest.dependencies.next).toBeDefined();
    for (const { output } of outputs) {
      expect(path.dirname(output)).toBe(root);
      await expect(assertHoisted(output)).resolves.toBeUndefined();
    }
  });

  it("rebuilds a kept workspace's project when its core changed, and only then", async () => {
    const templates = path.join(await scratch("praxis-matrix-templates-"), "templates");
    await cp(path.resolve("templates"), templates, { recursive: true });
    const target = TARGETS.find((item: { id: string }) => item.id === "vite-ts");
    const before = await buildKey(target, "omni", templates);
    expect(await buildKey(target, "omni", templates)).toBe(before);
    await appendFile(path.join(templates, "ui.omni/files/core-ts/omni-core.ts"), "\n// changed\n");
    expect(await buildKey(target, "omni", templates)).not.toBe(before);
  }, 60_000);
});
