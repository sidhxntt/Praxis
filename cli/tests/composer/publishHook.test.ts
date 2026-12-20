import { access, mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import { resolveModules } from "../../src/config/resolver";
import { quickConfig } from "../../src/config/schema";

const templatesRoot = path.resolve(__dirname, "../../templates");
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("composer beforePublish hook", () => {
  it("runs inside staging before the rename, and a failure leaves nothing behind", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-hook-"));
    roots.push(root);
    const config = { ...quickConfig("acme"), installDependencies: false, initializeGit: false };
    const destination = path.join(root, "acme");
    let seen = "";
    await composeProject(config, resolveModules(config), {
      templatesRoot,
      destination,
      beforePublish: async (staging) => {
        seen = staging;
        await expect(access(destination)).rejects.toThrow();
      },
    });
    expect(path.basename(seen)).toMatch(/^\.acme\.praxis-/);

    const failing = path.join(root, "broken");
    await expect(composeProject(config, resolveModules(config), {
      templatesRoot,
      destination: failing,
      beforePublish: async () => {
        throw new Error("render failed");
      },
    })).rejects.toThrow("render failed");
    await expect(access(failing)).rejects.toThrow();
    expect((await readdir(root)).filter((entry) => entry.startsWith(".broken."))).toEqual([]);
  });
});
