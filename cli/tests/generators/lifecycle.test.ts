import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ARCHITECTURE_RECORD_FILE, parseArchitectureRecord, renderAgentsMd, renderArchitectureMd } from "../../src/foundation";
import { recordedFeatures } from "../../src/generator/foundation";
import { generateResource } from "../../src/generators";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { cleanupScratch, expressProject, NOW, read, scratch, stubPrisma, VERSION } from "./helpers";

afterAll(cleanupScratch);

/** The files written from the record, which add, doctor and diff compose from the project's features. */
const RECORD_FILES = [ARCHITECTURE_RECORD_FILE, "AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md"];

async function withResources(): Promise<string> {
  const project = await expressProject();
  const prisma = stubPrisma();
  await generateResource("users", { cwd: project, fields: "email:string", now: NOW, prisma });
  await generateResource("orders", { cwd: project, fields: "title:string,price:int,ownerId:ref(users)", now: NOW, prisma });
  return project;
}

describe("generators and the project lifecycle", () => {
  it("praxiflow add after a resource re-renders the record and agent files with the new capability and keeps the features", async () => {
    const project = await withResources();
    const result = await addModule("cache.redis", { cwd: project, praxisVersion: VERSION, install: false });

    expect(result.status).toBe("added");
    expect(result.notes.filter((note) => note.includes("edited after generation"))).toEqual([]);
    const changed = result.changes.map((change) => change.path);
    for (const file of [ARCHITECTURE_RECORD_FILE, "AGENTS.md"]) expect(changed).toContain(file);

    const record = parseArchitectureRecord(JSON.parse(await read(project, ARCHITECTURE_RECORD_FILE)));
    expect(record.capabilities).toContain("redis-cache");
    expect(record.features).toEqual(["orders", "users"]);
    // The agent files are what the foundation renders from that record.
    const name = JSON.parse(await read(project, "praxis.config.json")).name as string;
    expect(await read(project, "AGENTS.md")).toBe(renderAgentsMd(record, { projectName: name }));
    expect(await read(project, "ARCHITECTURE.md")).toBe(renderArchitectureMd(record, { projectName: name }));
    expect(await read(project, "AGENTS.md")).toContain("redis-cache");
  });

  it("doctor and diff do not count the record or agent files a generator rewrote as edited", async () => {
    const project = await withResources();

    const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION });
    const edited = doctor.findings.find((finding) => finding.code === "files-edited");
    const editedFiles = (edited?.details ?? []).map((detail) => detail.file);
    for (const file of RECORD_FILES) expect(editedFiles).not.toContain(file);
    // The generated code is the project's own: doctor lists it as changed since generation.
    expect(editedFiles).toContain("src/http/router.ts");

    const diff = await runDiff({ cwd: project, praxisVersion: VERSION, stat: true });
    const differing = diff.entries.map((entry) => entry.path);
    for (const file of RECORD_FILES) expect(differing).not.toContain(file);
  });
});

describe("recordedFeatures", () => {
  it("reads the record's feature names, drops what is not one, and is undefined without a usable record", async () => {
    const root = await scratch("praxis-features-");
    expect(await recordedFeatures(root)).toBeUndefined();
    await writeFile(path.join(root, ARCHITECTURE_RECORD_FILE), "{ not json");
    expect(await recordedFeatures(root)).toBeUndefined();
    await writeFile(path.join(root, ARCHITECTURE_RECORD_FILE), JSON.stringify({ features: "orders" }));
    expect(await recordedFeatures(root)).toBeUndefined();
    await writeFile(path.join(root, ARCHITECTURE_RECORD_FILE), JSON.stringify({ features: ["orders", "Bad-Name", 3, "users"] }));
    expect(await recordedFeatures(root)).toEqual(["orders", "users"]);
  });
});
