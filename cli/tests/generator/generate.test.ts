import { EventEmitter } from "node:events";
import { access, mkdir, mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PraxisConfig, quickConfig, validateConfig } from "../../src/config/schema";
import { generateProject, PostGenerateError } from "../../src/generator/generate";
import { withStagingCleanup } from "../../src/generator/staging";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true })));
});

describe("generateProject", () => {
  it("generates a complete quick-start fullstack workspace", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = quickConfig("acme");
    config.installDependencies = false;
    config.initializeGit = false;

    const destination = await generateProject(config, { cwd: root });

    expect(destination).toBe(path.join(root, "acme"));
    expect(
      JSON.parse(await readFile(path.join(destination, "package.json"), "utf8")),
    ).toMatchObject({
      name: "acme",
      private: true,
      workspaces: ["frontend", "backend"],
    });
    expect(
      JSON.parse(
        await readFile(path.join(destination, "frontend/package.json"), "utf8"),
      ),
    ).toMatchObject({ dependencies: { next: expect.any(String) } });
    expect(
      JSON.parse(
        await readFile(path.join(destination, "backend/package.json"), "utf8"),
      ),
    ).toMatchObject({
      dependencies: {
        express: expect.any(String),
        "@prisma/client": expect.any(String),
        bcryptjs: expect.any(String),
      },
    });
    // Quick mode writes no deployment files nobody asked for.
    for (const file of [
      "docker-compose.yml",
      "frontend/vercel.json",
      ".railway/railway.ts",
      "backend/Dockerfile.backend",
      "frontend/Dockerfile.frontend",
    ]) {
      await expect(access(path.join(destination, file))).rejects.toThrow();
    }
  });

  it("keeps the composed project when install fails and says how to finish", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = quickConfig("acme");
    const calls: string[] = [];

    const failure = await generateProject(config, {
      cwd: root,
      findExecutable: (name) => `/usr/bin/${name}`,
      runCommand: async (command, args) => {
        calls.push([command, ...args].join(" "));
        throw new Error("install failed");
      },
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(PostGenerateError);
    const message = (failure as Error).message;
    expect(message).toContain('"npm install" failed: install failed');
    expect(message).toContain("The project was kept");
    expect(message).toContain(`cd ${path.join(root, "acme")} && npm install && git init`);
    expect(calls).toEqual(["npm install"]);
    await access(path.join(root, "acme", "package.json"));
  });

  it("keeps the project when git init fails after a successful install", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const failure = await generateProject(quickConfig("acme"), {
      cwd: root,
      findExecutable: (name) => `/usr/bin/${name}`,
      runCommand: async (command) => {
        if (command === "git") throw new Error("git exited with code 128");
      },
    }).catch((error: unknown) => error as Error);
    expect(failure.message).toContain('"git init" failed');
    expect(failure.message).toMatch(/&& git init$/);
    await access(path.join(root, "acme", "praxis.config.json"));
  });

  it("checks for required tools before composing anything", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = {
      schemaVersion: 3,
      name: "api",
      projectType: "pro-backend",
      pro: { stack: "python-django", requestedCapabilities: [], resolvedCapabilities: [] },
    } as unknown as PraxisConfig;
    const runCommand = vi.fn(async () => undefined);

    await expect(generateProject(config, {
      cwd: root,
      runCommand,
      findExecutable: () => undefined,
    })).rejects.toThrow(/required tools are missing[\s\S]*pdm to install dependencies[\s\S]*--no-install[\s\S]*git to initialize[\s\S]*--no-git/);
    expect(runCommand).not.toHaveBeenCalled();
    expect(await readdir(root)).toEqual([]);
  });

  it("refuses Yarn 2 and later before writing anything", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = validateConfig({ ...quickConfig("berry-app"), packageManager: "yarn" });
    const runCommand = vi.fn(async () => undefined);
    const readToolVersion = vi.fn(() => "4.5.1");

    await expect(generateProject(config, {
      cwd: root,
      runCommand,
      findExecutable: (name) => `/usr/bin/${name}`,
      readToolVersion,
    })).rejects.toThrow(/Nothing was generated[\s\S]*Yarn 1 \(classic\)[\s\S]*reports 4\.5\.1[\s\S]*--pm npm, pnpm or bun[\s\S]*--no-install/);
    expect(readToolVersion).toHaveBeenCalledWith("yarn");
    expect(runCommand).not.toHaveBeenCalled();
    expect(await readdir(root)).toEqual([]);
  });

  it("generates with Yarn 1, and does not refuse Yarn 2+ when it does not install", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const runCommand = vi.fn(async () => undefined);
    await generateProject(validateConfig({ ...quickConfig("classic-app"), packageManager: "yarn" }), {
      cwd: root,
      runCommand,
      findExecutable: (name) => `/usr/bin/${name}`,
      readToolVersion: () => "1.22.22",
    });
    expect(runCommand).toHaveBeenCalledWith("yarn", [], path.join(root, "classic-app"));

    const readToolVersion = vi.fn(() => "4.5.1");
    await generateProject(validateConfig({
      ...quickConfig("no-install-app"),
      packageManager: "yarn",
      installDependencies: false,
    }), { cwd: root, runCommand, findExecutable: (name) => `/usr/bin/${name}`, readToolVersion });
    // The version is read for the packageManager pin; Yarn 4 cannot be the
    // pin, so the default Yarn 1 release is pinned instead.
    expect(readToolVersion).toHaveBeenCalledWith("yarn");
    const pinned = JSON.parse(await readFile(path.join(root, "no-install-app", "package.json"), "utf8"));
    expect(pinned.packageManager).toMatch(/^yarn@1\.\d+\.\d+$/);
  });

  it("skips git init inside an existing repository", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    await mkdir(path.join(root, ".git"));
    const config = quickConfig("acme");
    config.installDependencies = false;
    const notes: string[] = [];
    const runCommand = vi.fn(async () => undefined);

    await generateProject(config, { cwd: root, runCommand, onNote: (note) => notes.push(note) });
    expect(runCommand).not.toHaveBeenCalled();
    expect(notes[0]).toContain(`inside the Git repository at ${root}`);
  });

  it("writes the intent record with praxisVersion and without run-time flags", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = quickConfig("acme");
    config.installDependencies = false;
    config.initializeGit = false;

    const destination = await generateProject(config, { cwd: root, praxisVersion: "1.2.3" });
    const record = JSON.parse(await readFile(path.join(destination, "praxis.config.json"), "utf8"));
    expect(record).toMatchObject({ schemaVersion: 3, praxisVersion: "1.2.3", name: "acme" });
    expect(record).not.toHaveProperty("installDependencies");
    expect(record).not.toHaveProperty("initializeGit");
    // The record is a valid configuration on its own.
    expect(() => validateConfig(record)).not.toThrow();
  });

  it("creates the project folder with mode 755", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = quickConfig("acme");
    config.installDependencies = false;
    config.initializeGit = false;
    const destination = await generateProject(config, { cwd: root });
    expect((await stat(destination)).mode & 0o777).toBe(0o755);
  });

  it("writes to --out and refuses to nest inside an existing project", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const config = quickConfig("acme");
    config.installDependencies = false;
    config.initializeGit = false;

    const first = await generateProject(config, { cwd: root });
    await expect(generateProject(config, { cwd: first }))
      .rejects.toThrow(/already a Praxis project[\s\S]*--out/);
    await expect(generateProject(config, { cwd: root }))
      .rejects.toThrow("destination acme already exists. To regenerate into a new folder, pass --out");

    const second = await generateProject(config, { cwd: first, outDir: "../acme-regenerated" });
    expect(second).toBe(path.join(root, "acme-regenerated"));
    expect(await readdir(first)).not.toContain("acme");
    await expect(generateProject(config, { cwd: root, outDir: "acme-regenerated" }))
      .rejects.toThrow("--out acme-regenerated already exists");
  });

  it("removes the staging folder when interrupted while composing", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-generate-"));
    roots.push(root);
    const destination = path.join(root, "acme");
    const signals = new EventEmitter();
    const exit = vi.fn();
    const target = {
      on: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => signals.on(signal, listener),
      off: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => signals.off(signal, listener),
      exit,
    };
    await mkdir(path.join(root, ".acme.praxis-older"));

    await withStagingCleanup(destination, async () => {
      await mkdir(path.join(root, ".acme.praxis-abc123", "nested"), { recursive: true });
      signals.emit("SIGINT", "SIGINT");
    }, target);

    expect(exit).toHaveBeenCalledWith(130);
    expect(await readdir(root)).toEqual([".acme.praxis-older"]);
    expect(signals.listenerCount("SIGINT")).toBe(0);
  });
});
