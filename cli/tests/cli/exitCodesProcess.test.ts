import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Ajv from "ajv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXIT_CODES } from "../../src/cli/exitCodes";
import { buildVerifySchema } from "../../src/verify/schema";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * The exit codes of spec 11.5, from the real entry point: what a script or
 * an agent sees from `praxiflow ...; echo $?`.
 */

let cli: BuiltCli;
let scratch: string;
const validate = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true }).compile(buildVerifySchema());

beforeAll(() => {
  cli = buildCli();
  scratch = mkdtempSync(path.join(os.tmpdir(), "praxis-exit-process-"));
}, 180_000);

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

function folder(name: string): string {
  const directory = path.join(scratch, name);
  mkdirSync(directory, { recursive: true });
  return directory;
}

/** Runs the built CLI with only `bin` (and nothing else) on PATH. */
function praxiflow(args: string[], options: { cwd: string; bin?: string }) {
  const bin = options.bin ?? folder("empty-bin");
  return spawnSync(process.execPath, [cli.entry, ...args], {
    cwd: options.cwd,
    encoding: "utf8",
    env: { HOME: os.homedir(), PATH: bin, CI: "true", NO_COLOR: "1" },
    timeout: 120_000,
  });
}

/** A folder on PATH with executable shell scripts as tools. */
function fakeBin(name: string, tools: Record<string, string>): string {
  const bin = folder(name);
  for (const [tool, body] of Object.entries(tools)) {
    const file = path.join(bin, tool);
    writeFileSync(file, `#!/bin/sh\n${body}\n`);
    chmodSync(file, 0o755);
  }
  return bin;
}

describe("exit codes from the built CLI", () => {
  it("2 for an unknown option", () => {
    const result = praxiflow(["--bogus"], { cwd: folder("usage") });
    expect(result.status).toBe(EXIT_CODES.usage);
    expect(result.stderr).toContain('Unknown option "--bogus"');
  });

  it("2 for verify outside a project", () => {
    const result = praxiflow(["verify"], { cwd: folder("outside") });
    expect(result.status).toBe(EXIT_CODES.usage);
    expect(result.stderr).toContain("No praxis.config.json found");
  });

  it.each([
    ["Clerk with Vue on Convex", ["--architecture", "serverless", "--platform", "convex", "--auth", "clerk", "--framework", "vue"]],
    ["search beside Clerk on Supabase", ["--architecture", "serverless", "--platform", "supabase", "--auth", "clerk", "--capabilities", "search"]],
  ])("2 for a refused combination (%s), with and without --json", (_label, flags) => {
    const cwd = folder("refused");
    const plain = praxiflow(["notes", ...flags, "--no-install", "--no-git"], { cwd });
    expect(plain.status).toBe(EXIT_CODES.usage);
    const json = praxiflow(["notes", ...flags, "--no-install", "--no-git", "--json"], { cwd });
    expect(json.status).toBe(EXIT_CODES.usage);
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, error: { code: "invalid_config" } });
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("3 when the install tool is missing, with nothing written", () => {
    const cwd = folder("missing-npm");
    const result = praxiflow(["acme", "--quick", "--no-git"], { cwd });
    expect(result.status).toBe(EXIT_CODES.environment);
    expect(result.stderr).toContain("required tools are missing");
    expect(readdirSync(cwd)).toEqual([]);
  });

  it("4 when the destination exists, with nothing written", () => {
    const cwd = folder("exists");
    mkdirSync(path.join(cwd, "acme"));
    const result = praxiflow(["acme", "--type", "frontend", "--no-install", "--no-git"], { cwd });
    expect(result.status).toBe(EXIT_CODES.composition);
    expect(readdirSync(path.join(cwd, "acme"))).toEqual([]);
  });

  it("5 when the install after generation fails, with the project kept", () => {
    const cwd = folder("install-fails");
    const bin = fakeBin("failing-npm", { npm: 'case "$1" in --version) echo 11.17.0 ;; *) echo "npm install failed" >&2; exit 1 ;; esac' });
    const result = praxiflow(["acme", "--type", "frontend", "--no-git"], { cwd, bin });
    expect(result.status).toBe(EXIT_CODES.postGeneration);
    expect(readdirSync(path.join(cwd, "acme"))).toContain("praxis.config.json");
    expect(result.stderr).toContain("npm install");
  });
});

describe("praxiflow verify from the built CLI", () => {
  function project(name: string, files: Record<string, string> = {}): string {
    const root = folder(name);
    writeFileSync(path.join(root, "praxis.config.json"), JSON.stringify({
      schemaVersion: 3,
      name,
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: [],
      packageManager: "npm",
    }));
    for (const [file, contents] of Object.entries(files)) writeFileSync(path.join(root, file), contents);
    mkdirSync(path.join(root, "node_modules"), { recursive: true });
    return root;
  }

  it("prints a report that matches its schema and exits 1 on problems", () => {
    const root = project("verify-findings", {
      "package.json": JSON.stringify({ scripts: { lint: "lint", test: "test" } }),
    });
    const bin = fakeBin("verify-npm", {
      npm: 'if [ "$2" = "lint" ]; then echo "src/a.ts(3,1): error TS2304: Cannot find name \'x\'."; exit 2; fi; exit 0',
    });
    const result = praxiflow(["verify", "--fast", "--json"], { cwd: root, bin });
    expect(result.status, result.stderr).toBe(EXIT_CODES.findings);
    const report = JSON.parse(result.stdout);
    expect(validate(report), JSON.stringify(validate.errors)).toBe(true);
    expect(report.steps.find((step: { id: string }) => step.id === "static.lint").findings[0]).toMatchObject({
      file: "src/a.ts", line: 3, rule: "typescript/TS2304",
    });
  });

  it("exits 3 when a required tool is missing, with a JSON error document", () => {
    const root = project("verify-no-docker", {
      "package.json": JSON.stringify({ scripts: {} }),
      "docker-compose.yml": "services: {}\n",
    });
    const result = praxiflow(["verify", "--json"], { cwd: root, bin: fakeBin("no-docker", { npm: "exit 0" }) });
    expect(result.status).toBe(EXIT_CODES.environment);
    const document = JSON.parse(result.stdout);
    expect(document).toMatchObject({ ok: false, error: { code: "missing_tools" } });
    expect(document.error.message).toContain("docker, needed to run the runtime checks");
    expect(validate(document)).toBe(true);

    // --fast leaves out the runtime checks and with them the need for Docker.
    const fast = praxiflow(["verify", "--fast"], { cwd: root, bin: fakeBin("no-docker-fast", { npm: "exit 0" }) });
    expect(fast.stderr).not.toContain("required tools are missing");
    expect(fast.stdout).toContain("Runtime\n  skipped: --fast");
  });
});
