import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LegacyPraxisConfig, PackageManager } from "../../src/config/schema";
import { composeProject } from "../../src/composer/compose";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

function config(packageManager: PackageManager = "npm"): LegacyPraxisConfig {
  return {
    schemaVersion: 3,
    name: "policy-app",
    projectType: "backend",
    language: "typescript",
    backend: { framework: "express", database: "none", auth: "none", cache: "none" },
    deployment: [],
    packageManager,
  };
}

async function fixture(modules: Record<string, Record<string, unknown>>, files: Record<string, string> = {}): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-policy-"));
  roots.push(root);
  for (const [id, manifest] of Object.entries(modules)) {
    const directory = path.join(root, "templates", id, "files");
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(root, "templates", id, "manifest.json"), JSON.stringify({ id, ...manifest }));
  }
  for (const [name, contents] of Object.entries(files)) {
    await writeFile(path.join(root, "templates", Object.keys(modules)[0], "files", name), contents);
  }
  return root;
}

async function compose(root: string, ids: string[], packageManager?: PackageManager): Promise<string> {
  const destination = path.join(root, "out");
  await composeProject(config(packageManager), ids, { templatesRoot: path.join(root, "templates"), destination });
  return destination;
}

describe("install policy in package contributions", () => {
  it("rejects an override that is a range rather than an exact version", async () => {
    const root = await fixture({
      a: { packages: [{ scope: "backend", overrides: { effect: "^3.22.0" } }] },
    });
    await expect(compose(root, ["a"])).rejects.toThrow('override "effect" must be an exact version');
  });

  it("rejects an override keyed by a nested selector the package managers spell differently", async () => {
    const root = await fixture({
      a: { packages: [{ scope: "backend", overrides: { "prisma>effect": "3.22.6" } }] },
    });
    await expect(compose(root, ["a"])).rejects.toThrow("is not a plain package name");
  });

  it("rejects a build approval that is not a boolean", async () => {
    const root = await fixture({
      a: { packages: [{ scope: "backend", allowBuilds: { esbuild: "yes" } }] },
    });
    await expect(compose(root, ["a"])).rejects.toThrow('allowBuilds entry "esbuild" must be true or false');
  });

  it("rejects two modules that disagree on one override", async () => {
    const root = await fixture({
      a: { packages: [{ scope: "backend", dependencies: { x: "1.0.0" }, overrides: { effect: "3.22.6" } }] },
      b: { packages: [{ scope: "backend", overrides: { effect: "3.22.5" } }] },
    });
    await expect(compose(root, ["a", "b"])).rejects.toThrow(
      'install policy conflict: overrides.effect is "3.22.6" from a and "3.22.5" from b',
    );
  });

  it("merges agreeing modules and skips contributions for a scope the layout lacks", async () => {
    const root = await fixture({
      a: { packages: [{ scope: "backend", dependencies: { x: "1.0.0" }, allowBuilds: { esbuild: true } }] },
      b: { packages: [
        { scope: "backend", allowBuilds: { esbuild: true, fsevents: false } },
        { scope: "frontend", allowBuilds: { lmdb: true } },
      ] },
    });
    const output = await compose(root, ["a", "b"]);
    const packageJson = JSON.parse(await readFile(path.join(output, "package.json"), "utf8"));
    expect(packageJson.allowScripts).toEqual({ esbuild: true, fsevents: false });
  });

  it("refuses to overwrite a policy field the template already wrote", async () => {
    const root = await fixture(
      { a: { overlays: [{ scope: "backend", source: "files" }], packages: [{ scope: "backend", overrides: { effect: "3.22.6" } }] } },
      { "package.json": JSON.stringify({ name: "x", overrides: { other: "1.0.0" } }) },
    );
    await expect(compose(root, ["a"])).rejects.toThrow('package.json already has a "overrides" field');
  });

  it("appends to a template's pnpm-workspace.yaml and refuses a key it already sets", async () => {
    const appended = await fixture(
      { a: { overlays: [{ scope: "root", source: "files" }], packages: [{ scope: "backend", dependencies: { x: "1.0.0" }, overrides: { effect: "3.22.6" } }] } },
      { "pnpm-workspace.yaml": "packages:\n  - backend\n" },
    );
    const output = await compose(appended, ["a"], "pnpm");
    expect(await readFile(path.join(output, "pnpm-workspace.yaml"), "utf8")).toBe(
      'packages:\n  - backend\n\n# Patched versions forced onto transitive dependencies.\noverrides:\n  "effect": "3.22.6"\n',
    );

    const clashing = await fixture(
      { a: { overlays: [{ scope: "root", source: "files" }], packages: [{ scope: "backend", dependencies: { x: "1.0.0" }, allowBuilds: { esbuild: true } }] } },
      { "pnpm-workspace.yaml": "allowBuilds:\n  esbuild: false\n" },
    );
    await expect(compose(clashing, ["a"], "pnpm")).rejects.toThrow('pnpm-workspace.yaml already sets "allowBuilds"');
  });
});
