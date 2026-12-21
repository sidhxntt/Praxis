import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addModule } from "../../src/lifecycle/add";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { loadProject } from "../../src/lifecycle/project";
import { cleanupScratch, flowConfig, legacyRecordProject, oldProject, proConfig, VERSION } from "./helpers";

afterEach(cleanupScratch);

const options = { praxisVersion: VERSION, install: false };

async function readRecord(project: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(project, "praxis.config.json"), "utf8"));
}

/** add, then doctor, diff and a second add all still load the project. */
async function expectLoadable(project: string): Promise<void> {
  await expect(loadProject(project, VERSION)).resolves.toBeDefined();
  const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION });
  expect(doctor.findings.map((finding) => finding.code)).not.toContain("config-invalid");
  await expect(runDiff({ cwd: project, praxisVersion: VERSION })).resolves.toBeDefined();
}

describe("praxiflow add on a project whose record Praxis 1.x wrote", () => {
  it("rewrites a 1.4.6 Express record whole as schema version 4", async () => {
    const { project, record: stored } = await legacyRecordProject(flowConfig());

    const result = await addModule("capability.redis-cache", { ...options, cwd: project });
    expect(result.status).toBe("added");
    expect(result.notes.join("\n")).toMatch(/schema version 3; it is now rewritten in schema version 4/);

    const record = await readRecord(project);
    expect(record.schemaVersion).toBe(4);
    expect(record).not.toHaveProperty("projectType");
    expect(record).not.toHaveProperty("language");
    expect(record).not.toHaveProperty("deployment");
    expect(record).toMatchObject({
      $schema: `https://unpkg.com/praxiflow@${VERSION}/schema/praxis.config.schema.json`,
      praxisVersion: "1.4.6",
      name: "app",
      shape: "backend",
      backend: {
        architecture: "server",
        stack: "express",
        database: "postgres",
        auth: { provider: "none" },
        capabilities: { requested: ["redis-cache"] },
      },
    });
    expect(record.modules).toContain("capability.redis-cache");
    expect(Object.keys(record).slice(-2)).toEqual(["modules", "fingerprints"]);
    // The digest is recomputed for the files add wrote.
    expect(record.fingerprints).toEqual(expect.any(String));
    expect(record.fingerprints).not.toEqual(stored.fingerprints);

    await expectLoadable(project);
    // A second add works on the rewritten record.
    await addModule("auth.jwt", { ...options, cwd: project });
    expect((await readRecord(project)).backend).toMatchObject({ auth: { provider: "jwt" } });
    await expectLoadable(project);
  });

  it("rewrites a 1.4.6 Django (pro-backend) record whole as schema version 4", async () => {
    const { project } = await legacyRecordProject(proConfig("python-django", []));

    await addModule("capability.kafka", { ...options, cwd: project });

    const record = await readRecord(project);
    expect(record.schemaVersion).toBe(4);
    expect(record).not.toHaveProperty("projectType");
    expect(record).not.toHaveProperty("pro");
    expect(record).toMatchObject({
      praxisVersion: "1.4.6",
      shape: "backend",
      backend: { architecture: "server", stack: "django", capabilities: { requested: ["kafka"] } },
    });
    await expectLoadable(project);
  });

  it("rewrites a 1.4.4 record (schema version 1, run-time flags saved) and keeps praxisVersion absent", async () => {
    const project = await oldProject("express-postgres");

    await addModule("capability.redis-cache", { ...options, cwd: project });

    const record = await readRecord(project);
    expect(record.schemaVersion).toBe(4);
    expect(record).not.toHaveProperty("praxisVersion");
    expect(record).not.toHaveProperty("installDependencies");
    expect(record).not.toHaveProperty("initializeGit");
    expect(record).toMatchObject({ name: "shop", shape: "backend", backend: { stack: "express" } });
    await expect(loadProject(project, VERSION)).resolves.toBeDefined();
    const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(doctor.findings.map((finding) => finding.code)).not.toContain("config-invalid");
  });
});
