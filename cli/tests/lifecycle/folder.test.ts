import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ARCHITECTURE_RECORD_FILE, parseArchitectureRecord, serializeArchitectureRecord } from "../../src/foundation";
import { addModule } from "../../src/lifecycle/add";
import { runDoctor } from "../../src/lifecycle/doctor";
import { loadProject } from "../../src/lifecycle/project";
import { runSync } from "../../src/lifecycle/sync";
import { cleanupScratch, flowConfig, generate, scratch, VERSION } from "./helpers";

/* A Praxis project that is one folder of its repository: the record's "folder". */

afterEach(cleanupScratch);

/** A generated project moved to <repository>/server, with the record saying so. */
async function inFolder(): Promise<{ repository: string; project: string }> {
  const repository = path.join(await scratch(), "shop");
  await mkdir(repository);
  const project = path.join(repository, "server");
  await rename(await generate(flowConfig()), project);
  const file = path.join(project, ARCHITECTURE_RECORD_FILE);
  const record = parseArchitectureRecord(JSON.parse(await readFile(file, "utf8")));
  await writeFile(file, serializeArchitectureRecord({ ...record, folder: "server" } as typeof record));
  return { repository, project };
}

describe("a project in a folder of its repository", () => {
  it("has agent files that name the folder, which sync, doctor and add keep", async () => {
    const { project } = await inFolder();
    const options = { cwd: project, praxisVersion: VERSION };
    await runSync(options);
    const agents = () => readFile(path.join(project, "AGENTS.md"), "utf8");
    expect(await agents()).toContain("working in `server/`.");
    expect(await agents()).toContain("Run these in `server/`, this project's folder in the repository.");
    expect(await agents()).toContain('pass `"project": "server"` to the `praxiflow` tools');
    expect((await runSync({ ...options, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);

    const { notes } = await addModule("deployment.render", { ...options, install: false });
    expect(notes.join("\n")).toContain("rootDir: server in render.yaml");
    expect(await agents()).toContain("Run these in `server/`");
    expect((await runDoctor(options)).findings.filter((finding) => finding.severity === "error")).toEqual([]);
  }, 60_000);

  it("is named by a command that is run above it", async () => {
    const { repository } = await inFolder();
    await mkdir(path.join(repository, "web"));
    await expect(loadProject(repository)).rejects.toThrow(/is not a Praxis project itself[\s\S]*The project is in server\.\nRun the command in that folder, or add --project server/);
    const report = await runDoctor({ cwd: repository });
    expect(report.findings[0]).toMatchObject({ code: "config-missing", fix: expect.stringContaining("--project server") });
  }, 60_000);

  it.each(["", ".", "../server", "/server", "server/"])("refuses the folder %j", async (folder) => {
    const { project } = await inFolder();
    const record = JSON.parse(await readFile(path.join(project, ARCHITECTURE_RECORD_FILE), "utf8"));
    expect(() => parseArchitectureRecord({ ...record, folder })).toThrow(/folder: must be the project's folder/);
  });
});
