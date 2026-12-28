import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { rm } from "node:fs/promises";
import { quickConfig } from "../../src/config/schema";
import { composeProject, planProject } from "../../src/composer/compose";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

async function fixtureRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-compose-"));
  temporaryDirectories.push(root);
  return root;
}

async function addModule(
  root: string,
  id: string,
  manifest: Record<string, unknown>,
  files: Record<string, string> = {},
): Promise<void> {
  const directory = path.join(root, "templates", id);
  await mkdir(path.join(directory, "files", "common"), { recursive: true });
  await writeFile(
    path.join(directory, "manifest.json"),
    JSON.stringify({ id, ...manifest }),
  );
  for (const [name, content] of Object.entries(files)) {
    const destination = path.join(directory, "files", "common", name);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
}

describe("composeProject", () => {
  it("copies overlays, replaces tokens, and merges package metadata", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "frontend.next",
      {
        overlays: [{ scope: "frontend", source: "files/common" }],
        packages: [
          {
            scope: "frontend",
            dependencies: { next: "15.1.7" },
            scripts: { dev: "next dev" },
          },
        ],
        env: [{ scope: "frontend", keys: ["NEXT_PUBLIC_APP_URL"] }],
      },
      {
        "README.md": "# {{projectName}}",
        "command.txt": "{{packageManager}} run dev",
        "package.json": JSON.stringify({ private: true }),
      },
    );

    const config = quickConfig("acme");
    config.deployment = [];
    const destination = path.join(root, "output", "acme");
    await composeProject(config, ["frontend.next"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    expect(await readFile(path.join(destination, "frontend/README.md"), "utf8"))
      .toBe("# acme");
    expect(await readFile(path.join(destination, "frontend/command.txt"), "utf8"))
      .toBe("npm run dev");
    expect(
      JSON.parse(
        await readFile(path.join(destination, "frontend/package.json"), "utf8"),
      ),
    ).toMatchObject({
      private: true,
      dependencies: { next: "15.1.7" },
      scripts: { dev: "next dev" },
    });
    expect(
      await readFile(path.join(destination, "frontend/.env.example"), "utf8"),
    ).toBe("NEXT_PUBLIC_APP_URL=\n");
  });

  it("copies a single-file overlay and puts script prefixes before other modules' scripts", async () => {
    const root = await fixtureRoot();
    await addModule(root, "app", { packages: [{ scope: "frontend", scripts: { dev: "next dev", build: "next build" } }] });
    await addModule(root, "ui", {
      overlays: [{ scope: "frontend", source: "lock.json" }, { scope: "frontend", source: "../ui/lock.json", target: "copy" }],
      packages: [{ scope: "frontend", scriptPrefixes: { dev: "node fetch.mjs", build: "node fetch.mjs", absent: "node fetch.mjs" } }],
    });
    await writeFile(path.join(root, "templates/ui/lock.json"), '{"name":"{{projectName}}"}');
    const destination = path.join(root, "output", "acme");
    const options = { templatesRoot: path.join(root, "templates") };
    const config = { ...quickConfig("acme"), deployment: [] };
    await composeProject(config, ["ui", "app"], { ...options, destination });
    for (const file of ["lock.json", "copy/lock.json"]) {
      expect(await readFile(path.join(destination, "frontend", file), "utf8")).toBe('{"name":"acme"}');
    }
    expect(JSON.parse(await readFile(path.join(destination, "frontend/package.json"), "utf8")).scripts)
      .toEqual({ dev: "node fetch.mjs && next dev", build: "node fetch.mjs && next build" });
    const plan = await planProject(config, ["ui", "app"], options);
    expect(plan.contributions.filter((item) => item.kind === "file").map((item) => item.path)).toEqual(["frontend/lock.json", "frontend/copy/lock.json"]);
  });

  it("removes staging output when two modules write conflicting files", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "first",
      { overlays: [{ scope: "root", source: "files/common" }] },
      { "shared.txt": "first" },
    );
    await addModule(
      root,
      "second",
      { overlays: [{ scope: "root", source: "files/common" }] },
      { "shared.txt": "second" },
    );
    const destination = path.join(root, "output", "acme");

    await expect(
      composeProject(quickConfig("acme"), ["first", "second"], {
        templatesRoot: path.join(root, "templates"),
        destination,
      }),
    ).rejects.toThrow('file conflict at "shared.txt"');
    await expect(readFile(destination)).rejects.toThrow();
  });

  it("allows an explicitly marked overlay to replace an existing file", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "base",
      { overlays: [{ scope: "frontend", source: "files/common" }] },
      { "src/App.tsx": "starter" },
    );
    await addModule(
      root,
      "ui.omni",
      { overlays: [{ scope: "frontend", source: "files/common", replace: true }] },
      { "src/App.tsx": "designed landing page" },
    );
    const config = quickConfig("acme");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    const destination = path.join(root, "output", "acme");

    await composeProject(config, ["base", "ui.omni"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    expect(await readFile(path.join(destination, "src/App.tsx"), "utf8"))
      .toBe("designed landing page");
  });

  it("copies pictures byte for byte", async () => {
    const root = await fixtureRoot();
    await addModule(root, "ui.omni", { overlays: [{ scope: "frontend", source: "files/common" }] });
    const picture = Buffer.from([0x52, 0x49, 0x46, 0x46, 0xff, 0xfe, 0x00, 0x80, 0xc3, 0x28]);
    const source = path.join(root, "templates", "ui.omni", "files", "common", "public", "orb.webp");
    await mkdir(path.dirname(source), { recursive: true });
    await writeFile(source, picture);
    const config = quickConfig("acme");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    const destination = path.join(root, "output", "acme");

    await composeProject(config, ["ui.omni"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    expect((await readFile(path.join(destination, "public", "orb.webp"))).equals(picture)).toBe(true);
  });

  it("applies ordered manifest patches", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "base",
      { overlays: [{ scope: "root", source: "files/common" }] },
      { "src/app.ts": "// modules\nexport const modules = [];\n" },
    );
    await addModule(root, "feature", {
      patches: [
        {
          scope: "root",
          file: "src/app.ts",
          find: "// modules",
          replace: '// modules\nimport "./{{projectName}}";',
        },
      ],
    });
    const destination = path.join(root, "output", "acme");

    await composeProject(quickConfig("acme"), ["base", "feature"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    expect(await readFile(path.join(destination, "src/app.ts"), "utf8")).toBe(
      '// modules\nimport "./acme";\nexport const modules = [];\n',
    );
  });

  it("filters overlays by project type", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "deployment",
      {
        overlays: [
          { scope: "root", source: "files/common", projectType: "fullstack" },
        ],
      },
      { "compose.yml": "fullstack" },
    );
    const config = quickConfig("acme");
    config.projectType = "frontend";
    config.backend = undefined;
    config.deployment = [];
    const destination = path.join(root, "output", "acme");

    await composeProject(config, ["deployment"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    await expect(readFile(path.join(destination, "compose.yml"))).rejects.toThrow();
  });

  it("filters cache-specific overlays, patches, packages, and environment", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "base",
      { overlays: [{ scope: "backend", source: "files/common" }] },
      { "src/server.ts": "// cache\n" },
    );
    await addModule(
      root,
      "cache",
      {
        overlays: [
          { scope: "backend", source: "files/common", cache: "redis" },
        ],
        patches: [
          {
            scope: "backend",
            file: "src/server.ts",
            find: "// cache",
            replace: "// cache\n// redis enabled",
            cache: "redis",
          },
        ],
        packages: [
          { scope: "backend", dependencies: { redis: "6.2.1" }, cache: "redis" },
          { scope: "backend", dependencies: { memjs: "1.3.2" }, cache: "memcached" },
          { scope: "backend", dependencies: { "no-cache": "1.0.0" }, cache: "none" },
        ],
        env: [
          { scope: "backend", keys: ["REDIS_ONLY"], cache: "redis" },
          { scope: "backend", keys: ["MEMCACHED_ONLY"], cache: "memcached" },
          { scope: "backend", keys: ["NO_CACHE"], cache: "none" },
        ],
      },
      { "src/lib/cache.ts": "export const cache = 'redis';\n" },
    );
    // No cache. The 1.x "memcached" selector is still read, and never matches in 2.0 (F3).
    const config = quickConfig("acme");
    config.backend!.cache = "none";
    config.deployment = [];
    const destination = path.join(root, "output", "acme");

    await composeProject(config, ["base", "cache"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    await expect(readFile(path.join(destination, "backend/src/lib/cache.ts"))).rejects.toThrow();
    expect(await readFile(path.join(destination, "backend/src/server.ts"), "utf8"))
      .toBe("// cache\n");
    const packageJson = JSON.parse(
      await readFile(path.join(destination, "backend/package.json"), "utf8"),
    );
    expect(packageJson.dependencies).toEqual({ "no-cache": "1.0.0" });
    expect(await readFile(path.join(destination, "backend/.env.example"), "utf8"))
      .toBe("NO_CACHE=\n");
  });

  it("filters and tokenizes Pro contributions by stack, capability, and cloud", async () => {
    const root = await fixtureRoot();
    await addModule(
      root,
      "pro",
      {
        overlays: [
          {
            scope: "root",
            source: "files/common",
            proStack: "go-gin",
            capability: "terraform",
            cloud: "aws",
          },
          {
            scope: "root",
            source: "files/common",
            proStack: "python-django",
          },
        ],
        env: [
          {
            scope: "root",
            keys: ["AWS_REGION"],
            capability: "terraform",
            cloud: "aws",
          },
          { scope: "root", keys: ["AZURE_REGION"], cloud: "azure" },
        ],
      },
      { "profile.txt": "{{proStack}}/{{cloud}}" },
    );
    const destination = path.join(root, "output", "acme");

    await composeProject({
      schemaVersion: 2,
      name: "acme",
      projectType: "pro-backend",
      pro: {
        stack: "go-gin",
        requestedCapabilities: ["terraform"],
        resolvedCapabilities: [
          "kubernetes",
          "terraform",
          "autoscaling",
          "high-availability",
          "edge-protection",
          "database-resilience",
          "cloud-secrets",
        ],
        cloud: "aws",
      },
      installDependencies: false,
      initializeGit: false,
    }, ["pro"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });

    expect(await readFile(path.join(destination, "profile.txt"), "utf8"))
      .toBe("go-gin/aws");
    expect(await readFile(path.join(destination, ".env.example"), "utf8"))
      .toBe("AWS_REGION=\n");
  });

  it("rejects manifest paths outside their allowed directories", async () => {
    const root = await fixtureRoot();
    await addModule(root, "unsafe", {
      overlays: [{ scope: "root", source: "../../outside" }],
    });

    await expect(
      composeProject(quickConfig("acme"), ["unsafe"], {
        templatesRoot: path.join(root, "templates"),
        destination: path.join(root, "output", "acme"),
      }),
    ).rejects.toThrow("overlay source escapes its allowed directory");
  });

  it("copies a folder another module shares into a target subdirectory", async () => {
    const root = await fixtureRoot();
    // One copy of a font family in the templates tree, used by two heroes.
    const shared = path.join(root, "templates", "shared", "fonts", "inter");
    await mkdir(shared, { recursive: true });
    await writeFile(path.join(shared, "inter.woff2"), Buffer.from([0, 1, 2, 3]));
    await writeFile(path.join(shared, "LICENSE.txt"), "OFL for {{projectName}}\n");
    await addModule(root, "hero", {
      overlays: [{ scope: "root", source: "../shared/fonts/inter", target: "public/fonts/inter" }],
    });

    const destination = path.join(root, "output", "acme");
    await composeProject(quickConfig("acme"), ["hero"], {
      templatesRoot: path.join(root, "templates"),
      destination,
    });
    expect([...await readFile(path.join(destination, "public/fonts/inter/inter.woff2"))]).toEqual([0, 1, 2, 3]);
    expect(await readFile(path.join(destination, "public/fonts/inter/LICENSE.txt"), "utf8")).toBe("OFL for acme\n");

    const plan = await planProject(quickConfig("acme"), ["hero"], { templatesRoot: path.join(root, "templates") });
    expect(plan.contributions.filter((item) => item.kind === "file").map((item) => item.path).sort())
      .toEqual(["public/fonts/inter/LICENSE.txt", "public/fonts/inter/inter.woff2"]);
  });

  it("rejects an overlay target outside the project", async () => {
    const root = await fixtureRoot();
    await addModule(root, "unsafe", {
      overlays: [{ scope: "root", source: "files/common", target: "../escape" }],
    }, { "a.txt": "a" });
    await expect(
      composeProject(quickConfig("acme"), ["unsafe"], {
        templatesRoot: path.join(root, "templates"),
        destination: path.join(root, "output", "acme"),
      }),
    ).rejects.toThrow("overlay output escapes its allowed directory");
  });

  it("rejects module identifiers containing path traversal", async () => {
    const root = await fixtureRoot();
    await expect(
      composeProject(quickConfig("acme"), ["../unsafe"], {
        templatesRoot: path.join(root, "templates"),
        destination: path.join(root, "output", "acme"),
      }),
    ).rejects.toThrow('invalid module id "../unsafe"');
  });
});
