import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { praxisVersion } from "../../src/config/record";
import { EXIT_CODES } from "../../src/cli/exitCodes";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * The status view, sync and explain from the real entry point: what a person
 * sees from `praxiflow` alone inside a project, and the exit codes scripts see.
 */

let cli: BuiltCli;
let scratch: string;
let project: string;

beforeAll(async () => {
  cli = buildCli();
  scratch = realpathSync(mkdtempSync(path.join(os.tmpdir(), "praxis-status-process-")));
  project = await generateProject(
    validateConfig({
      schemaVersion: 4,
      name: "api",
      shape: "backend",
      packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
      installDependencies: false,
      initializeGit: false,
    }),
    { cwd: scratch, praxisVersion: praxisVersion() },
  );
}, 180_000);

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
  cli?.cleanup();
});

function praxiflow(args: string[], cwd: string, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, [cli.entry, ...args], {
    cwd,
    encoding: "utf8",
    env: { HOME: os.homedir(), PATH: path.dirname(process.execPath), CI: "true", ...env },
    timeout: 120_000,
  });
}

describe("praxiflow inside and outside a project", () => {
  it("prints the status view for praxiflow alone inside a project, plain without a terminal", () => {
    const result = praxiflow([], path.join(project, "src"));
    expect(result.status).toBe(EXIT_CODES.success);
    expect(result.stdout).not.toMatch(/\u001b\[/);
    expect(result.stdout.split("\n")[0]).toMatch(/^api {2}\.\. · /);
    expect(result.stdout).toContain("Architecture\n  Backend       TypeScript + Express (server)");
    expect(result.stdout).toContain("Next\n  praxiflow verify");
    expect(result.stderr).toBe("");
  });

  it("still asks for a terminal (exit 2) outside a project", () => {
    const empty = path.join(scratch, "empty");
    mkdirSync(empty, { recursive: true });
    // A Git folder stops the search for a project above it.
    mkdirSync(path.join(empty, ".git"), { recursive: true });
    const result = praxiflow([], empty);
    expect(result.status).toBe(EXIT_CODES.usage);
    expect(result.stderr).toContain("The interactive builder needs a terminal");
  });

  it("exits 2 with a JSON error for sync, explain or status outside a project, and 1 for an invalid record", () => {
    const empty = path.join(scratch, "outside");
    mkdirSync(path.join(empty, ".git"), { recursive: true });
    for (const args of [["sync", "--json"], ["status", "--json"], ["explain", "src", "--json"]]) {
      const result = praxiflow(args, empty);
      expect(result.status, args.join(" ")).toBe(EXIT_CODES.usage);
      expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: "project_not_found" } });
    }
    const broken = path.join(scratch, "broken");
    mkdirSync(broken);
    for (const file of ["praxis.config.json", "praxis.fingerprints.json"]) {
      writeFileSync(path.join(broken, file), readFileSync(path.join(project, file), "utf8"));
    }
    writeFileSync(path.join(broken, "praxis.architecture.json"), "{}\n");
    const result = praxiflow(["sync", "--json"], broken);
    expect(result.status).toBe(EXIT_CODES.findings);
    expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: "invalid_architecture_record" } });
  });

  it("sync and explain run from the entry point", () => {
    const sync = praxiflow(["sync", "--dry-run"], project);
    expect(sync.status).toBe(0);
    expect(sync.stdout).toContain("Every agent file is up to date with praxis.architecture.json.");
    const explain = praxiflow(["explain", "src/modules/x/repository.ts"], project);
    expect(explain.status).toBe(0);
    expect(explain.stdout).toContain("  Layer        modules");
  });
});

