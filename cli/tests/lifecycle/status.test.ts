import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { buildStatusSchema } from "../../src/lifecycle/schemas";
import { formatStatus, runStatus, StatusReport } from "../../src/lifecycle/status";
import { cleanupScratch, generate, legacyRecordProject, proConfig, VERSION, generateWithoutArchitectureRecord } from "./helpers";

afterEach(cleanupScratch);

const validateStatus = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true }).compile(buildStatusSchema());

const express = () => validateConfig({
  schemaVersion: 4,
  name: "api",
  shape: "backend",
  packageManager: "npm",
  backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
});

const status = (project: string, version = VERSION) => runStatus({ cwd: project, praxisVersion: version });

async function addFeature(project: string, name: string): Promise<void> {
  await mkdir(path.join(project, "src/modules", name), { recursive: true });
  await writeFile(path.join(project, "src/modules", name, "index.ts"), `export const ${name} = {};\n`);
}

function valid(report: StatusReport): void {
  expect(validateStatus(report), JSON.stringify(validateStatus.errors)).toBe(true);
}

describe("the status view", () => {
  it("summarises a healthy Express project and suggests verify", async () => {
    const project = await generate(express());
    const report = await status(project);
    valid(report);
    expect(report.ok).toBe(true);
    expect(report.project).toEqual({ root: project, name: "api", writtenBy: VERSION, runningVersion: VERSION });
    expect(report.architecture).toMatchObject({
      kind: "server",
      backend: "express",
      name: "TypeScript + Express",
      root: "",
      frontend: null,
      record: true,
      features: [],
    });
    expect(report.architecture.layers).toEqual(["root", "config", "platform", "http", "modules", "jobs", "db", "tests"]);
    expect(report.doctor).toEqual({ ok: true, errors: 0, warnings: 0, problems: [], fixes: 0 });
    expect(report.agentFiles).toEqual({ available: true, stale: [], edited: [] });
    expect(report.addable.modules).toContain("deployment.docker");
    expect(report.addable.generators[0]).toMatch(/^praxiflow add resource <name>/);
    expect(report.upgrade).toMatchObject({ available: false, command: null });
    expect(report.next.command).toBe("praxiflow verify");
  });

  it("points at sync when an agent file is stale", async () => {
    const project = await generate(express());
    await addFeature(project, "orders");
    const report = await status(project);
    valid(report);
    expect(report.ok).toBe(false);
    expect(report.agentFiles.stale).toEqual(["praxis.architecture.json", "AGENTS.md"]);
    // The stale files are reported once, under agentFiles, not again as doctor problems.
    expect(report.doctor.problems).toEqual([]);
    expect(report.next).toEqual({ command: "praxiflow sync", reason: "2 agent files no longer match praxis.architecture.json and the code." });
  });

  it("offers an upgrade when the running Praxis is newer, and the writer's version when it is older", async () => {
    const project = await generate(express());
    const newer = await status(project, "10.0.0");
    expect(newer.upgrade).toMatchObject({ available: true, from: VERSION, to: "10.0.0", command: "praxiflow upgrade --dry-run" });
    const older = await status(project, "9.0.0");
    expect(older.upgrade).toMatchObject({ available: false, command: `npx praxiflow@${VERSION}` });
    expect(older.next.command).toBe(`npx praxiflow@${VERSION}`);
  });

  it("works on a project without an architecture record (Django, and a 1.x record)", async () => {
    const django = await generateWithoutArchitectureRecord(proConfig("python-django", ["redis-cache"]));
    const report = await status(django);
    valid(report);
    expect(report.architecture).toMatchObject({ kind: "server", backend: "django", record: false, layers: [], features: [] });
    expect(report.architecture.capabilities).toContain("redis-cache");
    expect(report.agentFiles.available).toBe(false);
    expect(report.addable.capabilities.length).toBeGreaterThan(0);
    expect(report.addable.capabilities.every((id) => id.startsWith("capability."))).toBe(true);
    expect(formatStatus(report, { color: false, location: "." })).toContain("agent files: not managed by sync in this project");

    const { project: legacy } = await legacyRecordProject(proConfig("python-django", []), "1.4.6");
    const old = await status(legacy);
    valid(old);
    expect(old.upgrade).toMatchObject({ available: true, from: "1.4.6", to: VERSION });
  });

  it("reads a Gin project's architecture record, as on Express", async () => {
    const report = await status(await generate(proConfig("go-gin", ["redis-cache"])));
    valid(report);
    expect(report.architecture).toMatchObject({ kind: "server", backend: "gin", record: true, layers: ["root", "config", "platform", "http", "modules", "jobs", "db"], features: [] });
    expect(report.architecture.capabilities).toContain("redis-cache");
  });

  it("renders calmly: colour only at a terminal, plain text otherwise (snapshots)", async () => {
    const project = await generate(express());
    await addFeature(project, "orders");
    const report = await status(project);
    const tty = formatStatus(report, { color: true, location: "." });
    const plain = formatStatus(report, { color: false, location: "." });
    expect(plain).not.toMatch(/\u001b\[/);
    expect(tty).toMatch(/\u001b\[/);
    expect(tty.replace(/\u001b\[[0-9;]*m/g, "")).toBe(plain);
    expect(plain).toMatchSnapshot("non-TTY");
    expect(tty).toMatchSnapshot("TTY");
  });

  it("prints plain text through the command when stdout is not a terminal, and JSON with --json", async () => {
    const project = await generate(express());
    const output: string[] = [];
    expect(await runLifecycleCommand("status", [], { write: (text) => output.push(text), cwd: project, praxisVersion: VERSION })).toBe(0);
    expect(output[0]).not.toMatch(/\u001b\[/);
    expect(output[0].split("\n")[0]).toBe(`api  . · Praxis ${VERSION}`);
    expect(output[0]).toContain("Next\n  praxiflow verify");

    const json: string[] = [];
    expect(await runLifecycleCommand("status", ["--json"], { write: (text) => json.push(text), cwd: path.join(project, "src"), praxisVersion: VERSION })).toBe(0);
    const parsed = JSON.parse(json[0]);
    valid(parsed);
    expect(parsed.project.root).toBe(project);

    const outside: string[] = [];
    await expect(runLifecycleCommand("status", ["--json"], { write: (text) => outside.push(text), cwd: path.dirname(project) }))
      .rejects.toMatchObject({ exitCode: 2 });
    expect(JSON.parse(outside[0])).toMatchObject({ ok: false, error: { code: "project_not_found" } });
  });
});
