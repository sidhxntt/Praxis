import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvalidFlagValueError } from "../../src/cli/answers";
import { CompositionError, EnvironmentError, EXIT_CODES, exitCodeFor, isExitCode } from "../../src/cli/exitCodes";
import { ReportedError } from "../../src/cli/output";
import { runCli } from "../../src/cli/run";
import { UsageError } from "../../src/cli/terminal";
import { quickConfig } from "../../src/config/schema";
import { UnsupportedValueError } from "../../src/config/suggest";
import { generateProject, MissingToolsError, PostGenerateError } from "../../src/generator/generate";
import { withStagingCleanup } from "../../src/generator/staging";
import { AddConflictError, AddInstallError } from "../../src/lifecycle/add";
import { LifecycleUsageError } from "../../src/lifecycle/cli";
import { OpenApiError } from "../../src/lifecycle/client/openapi";
import { AddUsageError } from "../../src/lifecycle/modules";
import { ProjectNotFoundError } from "../../src/lifecycle/project";
import { VerifyToolsMissingError } from "../../src/verify/tools";

const cliRoot = path.resolve(__dirname, "../..");
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function temporaryRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-exit-codes-"));
  roots.push(root);
  return root;
}

const installStep = { command: "npm", args: ["install"], purpose: "to install dependencies", skipFlag: "--no-install" as const };

describe("exit codes (spec 11.5)", () => {
  it("are exactly the documented table", () => {
    expect(EXIT_CODES).toEqual({
      success: 0,
      findings: 1,
      usage: 2,
      environment: 3,
      composition: 4,
      postGeneration: 5,
      interrupted: 130,
    });
    expect(isExitCode(4)).toBe(true);
    expect(isExitCode(143)).toBe(false);
  });

  it.each([
    ["a usage error", new UsageError("Unknown option"), EXIT_CODES.usage],
    ["an unsupported value", new UnsupportedValueError("Unsupported framework", "svelte", ["next"], undefined), EXIT_CODES.usage],
    ["an unsupported flag value", new InvalidFlagValueError("--type", new UnsupportedValueError("Unsupported --type", "mobile", ["frontend", "backend"], undefined)), EXIT_CODES.usage],
    ["a lifecycle usage error", new LifecycleUsageError("Usage: praxiflow add <module>"), EXIT_CODES.usage],
    ["an add usage error", new AddUsageError("unknown module"), EXIT_CODES.usage],
    ["a command run outside a project", new ProjectNotFoundError("/tmp/nowhere"), EXIT_CODES.usage],
    ["an invalid configuration", new Error('Invalid configuration: "language" must be one of typescript, javascript'), EXIT_CODES.usage],
    ["a missing install tool", new MissingToolsError("Nothing was generated because required tools are missing from PATH", [installStep]), EXIT_CODES.environment],
    ["a missing verify tool", new VerifyToolsMissingError([{ name: "docker", purpose: "to run the runtime checks", install: "https://docs.docker.com/get-docker/" }]), EXIT_CODES.environment],
    ["an environment error", new EnvironmentError("go is not installed"), EXIT_CODES.environment],
    ["a composition error", new CompositionError(new Error('patch target not found in "src/server.ts" (module x)')), EXIT_CODES.composition],
    ["an add conflict", new AddConflictError("cache.redis", ["anchor @praxis:startup is missing from src/server.ts"]), EXIT_CODES.composition],
    ["an existing destination", new Error("destination acme already exists. To regenerate into a new folder, pass --out"), EXIT_CODES.composition],
    ["a failed install after generation", new PostGenerateError("/tmp/acme", installStep, [], new Error("exit 1")), EXIT_CODES.postGeneration],
    [
      "a failed install after add",
      new AddInstallError({ status: "added", root: "/tmp/acme", module: "cache.redis", addedModules: [], changes: [], environment: [], notes: [], install: "npm install" }, "exit 1"),
      EXIT_CODES.postGeneration,
    ],
    ["a cancelled prompt", new Error("Operation cancelled"), EXIT_CODES.interrupted],
    ["an invalid OpenAPI file", new OpenApiError("paths is missing"), EXIT_CODES.findings],
    ["anything else", new Error("something broke"), EXIT_CODES.findings],
    ["a thrown string", "something broke", EXIT_CODES.findings],
  ])("map %s", (_label, error, code) => {
    expect(exitCodeFor(error)).toBe(code);
  });

  it("keep the code an already-reported error carries", () => {
    expect(exitCodeFor(new ReportedError(EXIT_CODES.environment))).toBe(EXIT_CODES.environment);
    expect(exitCodeFor(new ReportedError(EXIT_CODES.findings))).toBe(EXIT_CODES.findings);
  });

  it("report a --json usage error as exit code 2 after printing it", async () => {
    const write = vi.fn();
    await expect(runCli(["options", "--nope", "--json"], { create: vi.fn(), write }))
      .rejects.toMatchObject({ reported: true, exitCode: EXIT_CODES.usage });
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "usage" } });
  });

  it("report a composition failure as exit code 4 with nothing written", async () => {
    // A copy of the templates where one module patches an anchor that does not exist.
    const root = await temporaryRoot();
    const templates = path.join(root, "templates");
    await mkdir(templates);
    const real = path.join(cliRoot, "templates");
    for (const entry of await readdir(real)) {
      if (entry !== "auth.self-hosted") await symlink(path.join(real, entry), path.join(templates, entry));
    }
    const broken = path.join(templates, "auth.self-hosted");
    await mkdir(broken);
    for (const entry of await readdir(path.join(real, "auth.self-hosted"))) {
      if (entry !== "manifest.json") await symlink(path.join(real, "auth.self-hosted", entry), path.join(broken, entry));
    }
    const manifest = JSON.parse(await readFile(path.join(real, "auth.self-hosted", "manifest.json"), "utf8"));
    manifest.patches[0].find = "// @praxis:no-such-anchor";
    await writeFile(path.join(broken, "manifest.json"), JSON.stringify(manifest));

    const out = path.join(root, "out");
    await mkdir(out);
    const config = { ...quickConfig("acme"), installDependencies: false, initializeGit: false };
    const failure = await generateProject(config, { cwd: out, templatesRoot: templates }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CompositionError);
    expect((failure as Error).message).toMatch(/patch target not found/);
    expect(exitCodeFor(failure)).toBe(EXIT_CODES.composition);
    // Staging discarded, nothing written.
    expect(await readdir(out)).toEqual([]);
  });

  it("report Ctrl-C while composing as exit code 130 with staging removed", async () => {
    const root = await temporaryRoot();
    const signals = new EventEmitter();
    const exit = vi.fn();
    const target = {
      on: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => signals.on(signal, listener),
      off: (signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => signals.off(signal, listener),
      exit,
    };
    await withStagingCleanup(path.join(root, "acme"), async () => {
      await mkdir(path.join(root, ".acme.praxis-x1y2z3"));
      signals.emit("SIGINT", "SIGINT");
    }, target);
    expect(exit).toHaveBeenCalledWith(EXIT_CODES.interrupted);
    expect(await readdir(root)).toEqual([]);
  });
});
