import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatHelp } from "../../src/cli/help";
import {
  isLifecycleCommand,
  LifecycleUsageError,
  parseLifecycleArgs,
  runLifecycleCommand,
} from "../../src/lifecycle/cli";
import { existsSync } from "node:fs";
import { cleanupScratch, flowConfig, generate, oldProject, scratch, VERSION } from "./helpers";

afterEach(cleanupScratch);

function io(cwd: string) {
  const output: string[] = [];
  return { output, io: { write: (text: string) => output.push(text), cwd, praxisVersion: VERSION } };
}

describe("lifecycle command line", () => {
  it("recognises the four commands", () => {
    expect(["add", "doctor", "diff", "client"].every(isLifecycleCommand)).toBe(true);
    expect(isLifecycleCommand("my-app")).toBe(false);
    expect(formatHelp()).toContain("praxiflow add <module>");
    expect(formatHelp()).toContain("praxiflow doctor");
  });

  it("parses flags and rejects mistakes with usage errors", () => {
    expect(parseLifecycleArgs("doctor", ["--ignore", "a", "--ignore=b", "--json"]).flags)
      .toEqual({ "--ignore": ["a", "b"], "--json": true });
    expect(() => parseLifecycleArgs("add", [])).toThrow(LifecycleUsageError);
    expect(() => parseLifecycleArgs("add", ["cache.redis", "--bogus"])).toThrow(/Unknown option "--bogus"/);
    expect(() => parseLifecycleArgs("client", ["a.yaml", "--out"])).toThrow(/--out needs a dir/);
    expect(parseLifecycleArgs("add", ["--help"]).help).toBe(true);
  });

  it("prints help for each command", async () => {
    const { output, io: context } = io(await scratch());
    expect(await runLifecycleCommand("add", ["--help"], context)).toBe(0);
    expect(output[0]).toMatch(/^Usage:\n {2}praxiflow add <module>/);
  });

  it("doctor exits 0 on fresh output and 1 after a module file is deleted, with JSON output", async () => {
    const project = await generate(flowConfig({ backend: { framework: "express", database: "none", auth: "none", cache: "redis" } }));
    const fresh = io(path.dirname(project));
    expect(await runLifecycleCommand("doctor", [path.basename(project)], fresh.io)).toBe(0);
    expect(fresh.output[0]).toMatch(/^OK: 0 errors/m);

    await rm(path.join(project, "src/lib/cache.ts"));
    const broken = io(project);
    expect(await runLifecycleCommand("doctor", ["--json"], broken.io)).toBe(1);
    const report = JSON.parse(broken.output[0]);
    expect(report).toMatchObject({ ok: false, summary: { errors: 1 } });
  });

  it("doctor lists what --fix would do, --fix applies it, and --force needs --fix", async () => {
    const help = io(await scratch());
    expect(await runLifecycleCommand("doctor", ["--help"], help.io)).toBe(0);
    expect(help.output[0]).toContain("--fix");
    expect(help.output[0]).toContain("--force");
    await expect(runLifecycleCommand("doctor", ["--force"], help.io)).rejects.toThrow(/--force only works with --fix/);

    const project = await oldProject("express-postgres");
    const check = io(project);
    expect(await runLifecycleCommand("doctor", [], check.io)).toBe(1);
    expect(check.output[0]).toContain("[known-defect] F1");
    expect(check.output[0]).toContain("praxiflow doctor --fix would:");
    expect(check.output[0]).toContain("prisma.config.ts (F1, database.postgres): Delete prisma.config.ts.");
    expect(check.output[0]).toContain("against today's templates (no valid fingerprints)");
    expect(existsSync(path.join(project, "prisma.config.ts"))).toBe(true);

    const fix = io(project);
    expect(await runLifecycleCommand("doctor", ["--fix"], fix.io)).toBe(0);
    expect(fix.output[0]).toContain("Fixed (4 changes):");
    expect(fix.output[0]).toContain("exact, from the recorded fingerprints");
    expect(existsSync(path.join(project, "prisma.config.ts"))).toBe(false);

    const json = io(project);
    expect(await runLifecycleCommand("doctor", ["--fix", "--json"], json.io)).toBe(0);
    expect(JSON.parse(json.output[0])).toMatchObject({ ok: true, fixed: false, fixes: [], fingerprints: "valid" });
  });

  it("add prints the changes and next steps; diff --exit-code reports them", async () => {
    const project = await generate(flowConfig());
    const added = io(project);
    expect(await runLifecycleCommand("add", ["cache.redis", "--no-install"], added.io)).toBe(0);
    expect(added.output[0]).toContain("Added cache.redis to");
    expect(added.output[0]).toContain("+ src/lib/cache.ts");
    expect(added.output[0]).toContain("Set CACHE_URL in .env (see .env.example).");
    expect(added.output[0]).toContain("Install the new dependencies: npm install");

    const diff = io(project);
    expect(await runLifecycleCommand("diff", ["--exit-code", "--stat"], diff.io)).toBe(0);
    expect(diff.output[0]).toContain("No changes");
  });
});
