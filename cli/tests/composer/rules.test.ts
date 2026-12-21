import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LegacyPraxisConfig, quickConfig } from "../../src/config/schema";
import { composeProject, isBinaryContent } from "../../src/composer/compose";

// One test per rule documented in docs/manifest-system.md (finding F20).

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function fixtureRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-rules-"));
  roots.push(root);
  return root;
}

async function addModule(
  root: string,
  id: string,
  manifest: Record<string, unknown>,
  files: Record<string, string | Buffer> = {},
): Promise<string> {
  const directory = path.join(root, "templates", id);
  await mkdir(path.join(directory, "files"), { recursive: true });
  await writeFile(path.join(directory, "manifest.json"), JSON.stringify({ id, ...manifest }));
  for (const [name, content] of Object.entries(files)) {
    const destination = path.join(directory, "files", name);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  return directory;
}

function overlay(scope: string, extra: Record<string, unknown> = {}) {
  return { overlays: [{ scope, source: "files", ...extra }] };
}

function backendConfig(): LegacyPraxisConfig {
  const config = quickConfig("acme");
  config.projectType = "backend";
  config.frontend = undefined;
  config.deployment = [];
  return config;
}

function frontendConfig(): LegacyPraxisConfig {
  const config = quickConfig("acme");
  config.projectType = "frontend";
  config.backend = undefined;
  config.deployment = [];
  return config;
}

async function compose(root: string, config: LegacyPraxisConfig, modules: string[]) {
  const destination = path.join(root, "output", config.name);
  await composeProject(config, modules, {
    templatesRoot: path.join(root, "templates"),
    destination,
  });
  return destination;
}

describe("package contributions", () => {
  it("rejects two modules that pin the same dependency to different versions", async () => {
    const root = await fixtureRoot();
    await addModule(root, "first", { packages: [{ scope: "root", dependencies: { zod: "3.25.0" } }] });
    await addModule(root, "second", { packages: [{ scope: "root", dependencies: { zod: "4.1.0" } }] });

    await expect(compose(root, backendConfig(), ["first", "second"]))
      .rejects.toThrow(/package conflict in "package.json": dependencies\.zod is "3\.25\.0" from first and "4\.1\.0" from second/);
    await expect(stat(path.join(root, "output", "acme"))).rejects.toThrow();
  });

  it("rejects two modules that define the same script differently", async () => {
    const root = await fixtureRoot();
    await addModule(root, "first", { packages: [{ scope: "root", scripts: { build: "tsc" } }] });
    await addModule(root, "second", { packages: [{ scope: "root", scripts: { build: "vite build" } }] });

    await expect(compose(root, backendConfig(), ["first", "second"]))
      .rejects.toThrow(/scripts\.build/);
  });

  it("rejects a module that changes a value set by the template's package.json", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), {
      "package.json": JSON.stringify({ scripts: { start: "node dist/server.js" } }),
    });
    await addModule(root, "feature", { packages: [{ scope: "root", scripts: { start: "node server.js" } }] });

    await expect(compose(root, backendConfig(), ["base", "feature"]))
      .rejects.toThrow(/scripts\.start is "node dist\/server\.js" from the template's package\.json/);
  });

  it("accepts identical values from several modules and a module refining its own value", async () => {
    const root = await fixtureRoot();
    await addModule(root, "first", {
      packages: [
        { scope: "root", dependencies: { zod: "4.1.0" }, scripts: { build: "vite build" } },
        { scope: "root", language: "typescript", scripts: { build: "tsc -b && vite build" } },
      ],
    });
    await addModule(root, "second", { packages: [{ scope: "root", dependencies: { zod: "4.1.0" } }] });

    const output = await compose(root, backendConfig(), ["first", "second"]);
    expect(JSON.parse(await readFile(path.join(output, "package.json"), "utf8"))).toMatchObject({
      dependencies: { zod: "4.1.0" },
      scripts: { build: "tsc -b && vite build" },
    });
  });

  it("fails on a package.json that does not parse instead of replacing it", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "package.json": "{ \"private\": true, }" });
    await addModule(root, "feature", { packages: [{ scope: "root", dependencies: { zod: "4.1.0" } }] });

    await expect(compose(root, backendConfig(), ["base", "feature"]))
      .rejects.toThrow(/"package\.json" is not valid JSON/);
  });

  it("fails on a package.json that is not an object", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "package.json": "[]" });
    await addModule(root, "feature", { packages: [{ scope: "root", dependencies: { zod: "4.1.0" } }] });

    await expect(compose(root, backendConfig(), ["base", "feature"]))
      .rejects.toThrow(/must contain a JSON object/);
  });
});

describe("environment contributions", () => {
  it("replaces tokens in environment defaults", async () => {
    const root = await fixtureRoot();
    await addModule(root, "kafka", {
      env: [{ scope: "root", keys: ["KAFKA_GROUP_ID={{projectName}}", "KAFKA_PASSWORD"] }],
    });

    const output = await compose(root, backendConfig(), ["kafka"]);
    expect(await readFile(path.join(output, ".env.example"), "utf8"))
      .toBe("KAFKA_GROUP_ID=acme\nKAFKA_PASSWORD=\n");
  });

  it("collapses repeated keys and rejects two different defaults for one key", async () => {
    const root = await fixtureRoot();
    await addModule(root, "first", { env: [{ scope: "root", keys: ["PORT", "REDIS_URL=redis://cache:6379"] }] });
    await addModule(root, "second", { env: [{ scope: "root", keys: ["PORT="] }] });
    await addModule(root, "third", { env: [{ scope: "root", keys: ["REDIS_URL=redis://localhost:6379"] }] });

    const output = await compose(root, backendConfig(), ["first", "second"]);
    expect(await readFile(path.join(output, ".env.example"), "utf8"))
      .toBe("PORT=\nREDIS_URL=redis://cache:6379\n");
    await expect(compose(root, { ...backendConfig(), name: "other" }, ["first", "third"]))
      .rejects.toThrow(/environment conflict in "\.env\.example"/);
  });
});

describe("patches", () => {
  it("fails when the anchor appears more than once", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), {
      "compose.yml": "api:\n    env_file: .env\nworker:\n    env_file: .env\n",
    });
    await addModule(root, "feature", {
      patches: [{ scope: "root", file: "compose.yml", find: "    env_file:", replace: "    depends_on: [cache]\n    env_file:" }],
    });

    await expect(compose(root, backendConfig(), ["base", "feature"]))
      .rejects.toThrow('patch target is ambiguous in "compose.yml" (module feature): 2 matches');
  });

  it("inserts replacement text literally, without $ substitution patterns", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "run.sh": "# @praxis:env\n" });
    const replace = "export PRICE='$$5' MATCH='$&' FIRST='$1' NAMED='$<x>' AFTER=\"$'\"\n# @praxis:env";
    await addModule(root, "feature", {
      patches: [{ scope: "root", file: "run.sh", find: "# @praxis:env", replace }],
    });

    const output = await compose(root, backendConfig(), ["base", "feature"]);
    expect(await readFile(path.join(output, "run.sh"), "utf8")).toBe(`${replace}\n`);
  });

  it("matches LF anchors in a CRLF file and keeps the file CRLF", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), {
      "compose.yml": "services:\r\n  api:\r\n    image: api\r\n",
    });
    await addModule(root, "feature", {
      patches: [{ scope: "root", file: "compose.yml", find: "services:\n", replace: "services:\n  cache:\n    image: redis\n" }],
    });

    const output = await compose(root, backendConfig(), ["base", "feature"]);
    expect(await readFile(path.join(output, "compose.yml"), "utf8"))
      .toBe("services:\r\n  cache:\r\n    image: redis\r\n  api:\r\n    image: api\r\n");
  });

  it("lets an empty find string fill only an empty placeholder file", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "empty.py": "\n", "full.py": "x = 1\n" });
    await addModule(root, "fills", {
      patches: [{ scope: "root", file: "empty.py", find: "", replace: "import app\n" }],
    });
    await addModule(root, "clobbers", {
      patches: [{ scope: "root", file: "full.py", find: "", replace: "import app\n" }],
    });

    const output = await compose(root, backendConfig(), ["base", "fills"]);
    expect(await readFile(path.join(output, "empty.py"), "utf8")).toBe("import app\n\n");
    await expect(compose(root, { ...backendConfig(), name: "other" }, ["base", "clobbers"]))
      .rejects.toThrow(/ambiguous.*empty find string only fills an empty file/);
  });
});

describe("overlay files", () => {
  it("detects binary files by content and copies them byte for byte, whatever the extension", async () => {
    const root = await fixtureRoot();
    // Not valid UTF-8, contains the token bytes, and uses extensions outside
    // any picture or font list.
    const model = Buffer.concat([
      Buffer.from([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00, 0xff, 0xfe]),
      Buffer.from("{{projectName}}"),
      Buffer.from([0xc3, 0x28, 0x80]),
    ]);
    const wasm = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x7b, 0x7b]);
    const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n%"), Buffer.from([0xe2, 0xe3, 0xcf, 0xd3]), Buffer.from("\n{{projectName}}\n")]);
    await addModule(root, "assets", overlay("root"), {
      "public/scene.glb": model,
      "public/engine.wasm": wasm,
      "public/guide.pdf": pdf,
      "notes.tmpl": "Project {{projectName}}\n",
    });

    const output = await compose(root, backendConfig(), ["assets"]);
    expect((await readFile(path.join(output, "public/scene.glb"))).equals(model)).toBe(true);
    expect((await readFile(path.join(output, "public/engine.wasm"))).equals(wasm)).toBe(true);
    expect((await readFile(path.join(output, "public/guide.pdf"))).equals(pdf)).toBe(true);
    expect(await readFile(path.join(output, "notes.tmpl"), "utf8")).toBe("Project acme\n");
  });

  it("classifies text and binary content", () => {
    expect(isBinaryContent(Buffer.from("plain text — with UTF-8\n"))).toBe(false);
    expect(isBinaryContent(Buffer.from([0x61, 0x00, 0x62]))).toBe(true);
    expect(isBinaryContent(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isBinaryContent(Buffer.alloc(0))).toBe(false);
  });

  it("preserves the executable bit", async () => {
    const root = await fixtureRoot();
    const directory = await addModule(root, "django", overlay("root"), {
      "manage.py": "#!/usr/bin/env python\n",
      "settings.py": "DEBUG = False\n",
    });
    await chmod(path.join(directory, "files", "manage.py"), 0o755);

    const output = await compose(root, backendConfig(), ["django"]);
    expect((await stat(path.join(output, "manage.py"))).mode & 0o777).toBe(0o755);
    expect((await stat(path.join(output, "settings.py"))).mode & 0o777).toBe(0o644);
  });

  it("replaces tokens in file and directory names", async () => {
    const root = await fixtureRoot();
    await addModule(root, "named", overlay("root"), {
      "src/{{projectName}}/{{projectName}}.config.ts": "export const name = \"{{projectName}}\";\n",
    });

    const output = await compose(root, backendConfig(), ["named"]);
    expect(await readFile(path.join(output, "src/acme/acme.config.ts"), "utf8"))
      .toBe('export const name = "acme";\n');
  });

  it("restores dotfiles that npm cannot pack under their real name", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), {
      gitignore: ".env\nnode_modules/\n",
      gitattributes: "* text=auto eol=lf\n*.sh text eol=lf\n",
    });

    const output = await compose(root, backendConfig(), ["base"]);
    expect(await readFile(path.join(output, ".gitignore"), "utf8")).toBe(".env\nnode_modules/\n");
    expect(await readFile(path.join(output, ".gitattributes"), "utf8")).toContain("*.sh text eol=lf");
    await expect(stat(path.join(output, "gitignore"))).rejects.toThrow();
  });

  it("writes a default .gitattributes with LF line endings", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "README.md": "# acme\n" });

    const output = await compose(root, backendConfig(), ["base"]);
    expect(await readFile(path.join(output, ".gitattributes"), "utf8")).toContain("* text=auto eol=lf");
  });

  it("publishes the project folder with ordinary directory permissions", async () => {
    const root = await fixtureRoot();
    await addModule(root, "base", overlay("root"), { "README.md": "# acme\n" });

    const output = await compose(root, backendConfig(), ["base"]);
    expect((await stat(output)).mode & 0o777).toBe(0o755);
  });
});

describe("output scopes", () => {
  it("does not let a backend-scoped module write into a frontend-only project", async () => {
    const root = await fixtureRoot();
    await addModule(root, "frontend", overlay("frontend"), { "index.html": "<main></main>\n" });
    await addModule(root, "docker", {
      overlays: [
        { scope: "frontend", source: "files/frontend" },
        { scope: "backend", source: "files/backend" },
      ],
      patches: [{ scope: "backend", file: "Dockerfile.backend", find: "FROM", replace: "FROM" }],
      packages: [{ scope: "backend", dependencies: { express: "5.1.0" } }],
      env: [{ scope: "backend", keys: ["PORT"] }],
    }, {
      "frontend/Dockerfile.frontend": "FROM nginx\n",
      "backend/Dockerfile.backend": "FROM node\n",
    });

    const output = await compose(root, frontendConfig(), ["frontend", "docker"]);
    expect(await readFile(path.join(output, "Dockerfile.frontend"), "utf8")).toBe("FROM nginx\n");
    await expect(stat(path.join(output, "Dockerfile.backend"))).rejects.toThrow();
    await expect(stat(path.join(output, "package.json"))).rejects.toThrow();
    await expect(stat(path.join(output, ".env.example"))).rejects.toThrow();
  });

  it("does not let a frontend-scoped module write into a backend-only project", async () => {
    const root = await fixtureRoot();
    await addModule(root, "docker", {
      overlays: [
        { scope: "frontend", source: "files/frontend" },
        { scope: "backend", source: "files/backend" },
      ],
      env: [{ scope: "frontend", keys: ["VITE_APP_URL"] }],
    }, {
      "frontend/Dockerfile.frontend": "FROM nginx\n",
      "backend/Dockerfile.backend": "FROM node\n",
    });

    const output = await compose(root, backendConfig(), ["docker"]);
    expect(await readFile(path.join(output, "Dockerfile.backend"), "utf8")).toBe("FROM node\n");
    await expect(stat(path.join(output, "Dockerfile.frontend"))).rejects.toThrow();
    await expect(stat(path.join(output, ".env.example"))).rejects.toThrow();
  });

  it("rejects a manifest with an unknown scope", async () => {
    const root = await fixtureRoot();
    await addModule(root, "odd", overlay("server"), { "a.txt": "a" });

    await expect(compose(root, backendConfig(), ["odd"]))
      .rejects.toThrow('odd: overlay has invalid scope "server"');
  });

  it("rejects a framework rewrite with an unknown rule, or a pattern with a rule that is not owned", async () => {
    const root = await fixtureRoot();
    await addModule(root, "odd", {
      ...overlay("backend"),
      rewrites: [{ scope: "backend", path: "cache.db", rule: "ignore", writtenBy: "a tool" }],
    }, { "a.txt": "a" });
    await expect(compose(root, backendConfig(), ["odd"]))
      .rejects.toThrow('odd: a rewrite needs a string "path", a string "writtenBy" and a "rule" of owned, next-tsconfig, next-agents-blocks');

    const other = await fixtureRoot();
    await addModule(other, "odd", {
      ...overlay("backend"),
      rewrites: [{ scope: "backend", path: "*.json", rule: "next-tsconfig", writtenBy: "a tool" }],
    }, { "a.txt": "a" });
    await expect(compose(other, backendConfig(), ["odd"]))
      .rejects.toThrow('odd: only an "owned" rewrite may name a pattern or folder (*.json)');
  });
});
