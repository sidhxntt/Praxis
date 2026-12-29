import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runSync } from "../../src/lifecycle/sync";
import { readTree } from "../../src/lifecycle/tree";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { doctorStep } from "../../src/verify/steps/static";
import { cleanupScratch, generate, VERSION } from "./helpers";

/**
 * The exclude list in praxis.config.json: a project with its own CI and no
 * Kubernetes says so once, and every command leaves those files alone.
 */

afterEach(cleanupScratch);

const express = () => validateConfig({
  schemaVersion: 4, name: "shop", shape: "backend", packageManager: "npm",
  backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
});

const EXCLUDE = [".github/", "Dockerfile", "docs/decisions/template.md", "src/platform/README.md"];

/** A project that deleted Praxis's workflows and keeps a Dockerfile of its own. */
async function ownCi(exclude: string[] | null = EXCLUDE): Promise<string> {
  const project = await generate(express());
  await rm(path.join(project, ".github"), { recursive: true });
  await rm(path.join(project, "docs/decisions/template.md"));
  await rm(path.join(project, "src/platform/README.md"));
  await writeFile(path.join(project, "Dockerfile"), "FROM node:24\n");
  const file = path.join(project, "praxis.config.json");
  const { modules, fingerprints, ...rest } = JSON.parse(await readFile(file, "utf8"));
  await writeFile(file, `${JSON.stringify({ ...rest, ...(exclude ? { exclude } : {}), modules, fingerprints }, null, 2)}\n`);
  return project;
}

const covered = (file: string) => /^(\.github\/|Dockerfile$|docs\/decisions\/template\.md$|src\/platform\/README\.md$)/.test(file);

describe("the exclude list", () => {
  it("keeps doctor quiet about the files, and says how many it covers", async () => {
    const before = await runDoctor({ cwd: await ownCi(null), praxisVersion: VERSION });
    expect(before.ok).toBe(false);

    const project = await ownCi();
    const report = await runDoctor({ cwd: project, praxisVersion: VERSION, strict: true });
    expect(report.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "files-excluded", message: expect.stringContaining(".github/dependabot.yml") }));
    expect(JSON.stringify(report.findings.filter((finding) => finding.code !== "files-excluded"))).not.toMatch(/\.github|"Dockerfile/);
    // A file it does not cover is still an error.
    await rm(path.join(project, "src/server.ts"));
    expect((await runDoctor({ cwd: project, praxisVersion: VERSION })).findings).toContainEqual(expect.objectContaining({ code: "file-missing", file: "src/server.ts" }));
  });

  it("is honoured by verify's doctor step", async () => {
    const run = async (project: string) => (await runVerify({
      project: loadVerifyProject(project), praxisVersion: VERSION, steps: [doctorStep], env: {}, findExecutable: () => "x",
    })).report.ok;
    expect(await run(await ownCi(null))).toBe(false);
    expect(await run(await ownCi())).toBe(true);
  });

  it("keeps the files out of diff", async () => {
    const paths = async (project: string) => (await runDiff({ cwd: project, praxisVersion: VERSION, stat: true })).entries.map((entry) => entry.path);
    expect((await paths(await ownCi(null))).some(covered)).toBe(true);
    expect(await paths(await ownCi())).toEqual([]);
  });

  it("keeps upgrade, sync --force, doctor --fix and add from writing them", async () => {
    const project = await ownCi();
    // As if a newer Praxis had never written them for this project: upgrade and --fix would create them.
    const prints = path.join(project, "praxis.fingerprints.json");
    const files = Object.keys(JSON.parse(await readFile(prints, "utf8")).files);
    expect(files.some(covered)).toBe(true);
    await rm(prints);
    await runDoctor({ cwd: project, praxisVersion: "99.0.0", fix: true });
    const upgrade = await runUpgrade({ cwd: project, praxisVersion: "99.0.0" });
    expect([...upgrade.applied, ...upgrade.manual].map((item) => item.path).filter(covered)).toEqual([]);
    await runSync({ cwd: project, praxisVersion: "99.0.0", force: true });
    const added = await addModule("capability.redis-cache", { cwd: project, praxisVersion: "99.0.0", install: false });
    expect(added.changes.map((item) => item.path).filter(covered)).toEqual([]);
    expect(added.notes.join("\n")).toContain(".github/workflows/ci.yml is on the exclude list in praxis.config.json");

    const tree = await readTree(project);
    expect([...tree.keys()].filter(covered)).toEqual(["Dockerfile"]);
    expect(tree.get("Dockerfile")!.contents.toString()).toBe("FROM node:24\n");
    // Every command that rewrote praxis.config.json kept the list.
    expect(JSON.parse(tree.get("praxis.config.json")!.contents.toString()).exclude).toEqual(EXCLUDE);
  }, 120_000);
});
