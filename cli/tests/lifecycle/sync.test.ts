import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { ArchitectureInputError } from "../../src/foundation";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { readFingerprints, sha256 } from "../../src/lifecycle/fingerprints";
import { buildSyncSchema } from "../../src/lifecycle/schemas";
import { agentFileState, insideProject, NoArchitectureRecordError, runSync } from "../../src/lifecycle/sync";
import { loadProject } from "../../src/lifecycle/project";
import { loadVerifyProject } from "../../src/verify/project";
import { cleanupScratch, generate, proConfig, VERSION, withoutFingerprints, generateWithoutArchitectureRecord } from "./helpers";

afterEach(cleanupScratch);

const validateSync = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true }).compile(buildSyncSchema());

function express(overrides: Record<string, unknown> = {}) {
  return validateConfig({
    schemaVersion: 4,
    name: "api",
    shape: "backend",
    packageManager: "npm",
    backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    ...overrides,
  });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");
const record = async (project: string) => JSON.parse(await read(project, "praxis.architecture.json"));

async function addFeature(project: string, name: string): Promise<void> {
  await mkdir(path.join(project, "src/modules", name), { recursive: true });
  await writeFile(path.join(project, "src/modules", name, "index.ts"), `export const ${name} = {};\n`);
}

const sync = (project: string, options: { dryRun?: boolean; force?: boolean } = {}) =>
  runSync({ cwd: project, praxisVersion: VERSION, ...options });

const doctor = (project: string) => runDoctor({ cwd: project, praxisVersion: VERSION });

describe("the runtime section verify asks for", () => {
  it("is read by verify, and leaves explain, sync and doctor working", async () => {
    const project = await generate(express());
    const runtime = { service: "web", port: 3000, healthPaths: ["/healthz"] };
    await writeFile(path.join(project, "praxis.architecture.json"), `${JSON.stringify({ ...(await record(project)), runtime }, null, 2)}\n`);
    expect(loadVerifyProject(project).record?.runtime).toEqual(runtime);
    for (const args of [["explain", "src/platform/database.ts"], ["status"], ["sync", "--dry-run"]] as const) {
      expect(await runLifecycleCommand(args[0], args.slice(1), { write: () => undefined, cwd: project }), args.join(" ")).toBe(0);
    }
    expect((await doctor(project)).summary.errors).toBe(0);
    // A new feature goes into the record beside it.
    await addFeature(project, "orders");
    await sync(project, { force: true });
    expect(await record(project)).toMatchObject({ runtime, features: ["orders"] });
  });
});

describe("praxiflow sync", () => {
  it("finds nothing to do on a freshly generated project", async () => {
    const project = await generate(express());
    const report = await sync(project);
    expect(report.written).toBe(false);
    expect(report.files.every((file) => file.action === "unchanged")).toBe(true);
    expect(report.files.map((file) => file.path)).toEqual([
      "praxis.architecture.json",
      "AGENTS.md",
      "ARCHITECTURE.md",
      "CLAUDE.md",
      "src/http/README.md",
      "src/modules/README.md",
      "src/platform/README.md",
      ".dependency-cruiser.cjs",
    ]);
    expect(validateSync(report), JSON.stringify(validateSync.errors)).toBe(true);
    const checked = await doctor(project);
    expect(checked.findings.filter((finding) => finding.code.startsWith("agent-"))).toEqual([]);
  });

  it("adds a new module folder to the record's features and rewrites the agent files (acceptance)", async () => {
    const project = await generate(express());
    expect((await record(project)).features).toEqual([]);
    await addFeature(project, "orders");

    // doctor (and so CI) fails until sync runs.
    const before = await doctor(project);
    expect(before.ok).toBe(false);
    const stale = before.findings.find((finding) => finding.code === "agent-files-stale");
    expect(stale?.severity).toBe("error");
    expect(stale?.details?.map((detail) => detail.file)).toEqual(["praxis.architecture.json", "AGENTS.md"]);
    // The stale files are not also reported as template upgrades.
    expect(before.findings.find((finding) => finding.code === "upgrade-available")).toBeUndefined();

    const report = await sync(project);
    expect(report.written).toBe(true);
    expect(report.features).toEqual({ before: [], after: ["orders"], added: ["orders"], removed: [], ignored: [] });
    expect(report.files.filter((file) => file.action !== "unchanged").map((file) => [file.path, file.action])).toEqual([
      ["praxis.architecture.json", "update"],
      ["AGENTS.md", "update"],
    ]);
    expect((await record(project)).features).toEqual(["orders"]);
    expect(await read(project, "AGENTS.md")).toContain("`orders`");

    // The written files are Praxis's again: fingerprints follow, and doctor is clean and exact.
    const loaded = await loadProject(project, VERSION);
    const prints = await readFingerprints(project, loaded.record);
    expect(prints.status).toBe("valid");
    if (prints.status === "valid") {
      expect(prints.fingerprints.files["AGENTS.md"]).toBe(sha256(await readFile(path.join(project, "AGENTS.md"))));
    }
    const after = await doctor(project);
    expect(after.ok).toBe(true);
    expect(after.fingerprints).toBe("valid");
    expect(after.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(after.findings.find((finding) => finding.code === "upgrade-available")).toBeUndefined();

    // Running it again changes nothing (idempotent).
    const again = await sync(project);
    expect(again.written).toBe(false);
  });

  it.each([
    ["convex", "convex/orders", "handler.ts"],
    ["supabase", "supabase/functions/orders", "index.ts"],
  ] as const)("on %s, a feature folder synced into the record leaves doctor and diff clean", async (platform, folder, entry) => {
    const project = await generate(validateConfig({
      schemaVersion: 4,
      name: "notes",
      shape: "backend",
      packageManager: "npm",
      backend: { architecture: "serverless", platform, auth: { provider: "platform" } },
    }));
    await mkdir(path.join(project, folder), { recursive: true });
    await writeFile(path.join(project, folder, entry), "export const orders = {};\n");
    expect((await doctor(project)).findings.find((finding) => finding.code === "agent-files-stale")).toBeDefined();

    const report = await sync(project);
    expect(report.features.added).toEqual(["orders"]);
    expect((await record(project)).features).toContain("orders");

    // doctor, diff and add compose the foundation with the project's feature
    // folders, so the record and agent files sync wrote are not drift.
    const after = await doctor(project);
    expect(after.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(after.findings.find((finding) => finding.code === "upgrade-available")).toBeUndefined();
    const diff = await runDiff({ cwd: project, praxisVersion: VERSION });
    expect(diff.entries.map((item) => item.path)).not.toContain("praxis.architecture.json");
    expect(diff.entries.map((item) => item.path)).not.toContain("AGENTS.md");
  });

  it("drops a deleted module folder from the record", async () => {
    const project = await generate(express());
    await addFeature(project, "orders");
    await addFeature(project, "users");
    await sync(project);
    await rm(path.join(project, "src/modules/orders"), { recursive: true });
    const report = await sync(project);
    expect(report.features.removed).toEqual(["orders"]);
    expect((await record(project)).features).toEqual(["users"]);
  });

  it("leaves a hand-edited AGENTS.md alone without --force and rewrites it with --force (acceptance)", async () => {
    const project = await generate(express());
    const edited = `${await read(project, "AGENTS.md")}\n## Our team rules\n\nAlways pair on migrations.\n`;
    await writeFile(path.join(project, "AGENTS.md"), edited);
    await addFeature(project, "orders");

    const report = await sync(project);
    expect(report.files.find((file) => file.path === "AGENTS.md")).toMatchObject({ action: "skip", forced: false });
    expect(await read(project, "AGENTS.md")).toBe(edited);
    // The record still takes the new feature.
    expect((await record(project)).features).toEqual(["orders"]);

    // doctor notes the edit but does not fail on it.
    const checked = await doctor(project);
    expect(checked.ok).toBe(true);
    expect(checked.findings.find((finding) => finding.code === "agent-files-edited")?.message).toContain("AGENTS.md");
    expect((await agentFileState(await loadProject(project, VERSION))).edited).toEqual(["AGENTS.md"]);

    const forced = await sync(project, { force: true });
    expect(forced.files.find((file) => file.path === "AGENTS.md")).toMatchObject({ action: "update", forced: true });
    const rewritten = await read(project, "AGENTS.md");
    expect(rewritten).not.toContain("Our team rules");
    expect(rewritten).toContain("`orders`");
    expect((await doctor(project)).findings.find((finding) => finding.code === "agent-files-edited")).toBeUndefined();
  });

  it("writes nothing with --dry-run", async () => {
    const project = await generate(express());
    await addFeature(project, "orders");
    const agents = await read(project, "AGENTS.md");
    const config = await read(project, "praxis.config.json");
    const report = await sync(project, { dryRun: true });
    expect(report.dryRun).toBe(true);
    expect(report.written).toBe(false);
    expect(report.files.find((file) => file.path === "AGENTS.md")?.action).toBe("update");
    expect(await read(project, "AGENTS.md")).toBe(agents);
    expect(await read(project, "praxis.config.json")).toBe(config);
    expect((await record(project)).features).toEqual([]);
  });

  it("treats a deleted folder note as an edit, and writes it again with --force", async () => {
    const project = await generate(express());
    await rm(path.join(project, "src/modules/README.md"));
    const report = await sync(project);
    expect(report.files.find((file) => file.path === "src/modules/README.md")?.action).toBe("skip");
    expect(existsSync(path.join(project, "src/modules/README.md"))).toBe(false);
    const forced = await sync(project, { force: true });
    expect(forced.files.find((file) => file.path === "src/modules/README.md")?.action).toBe("create");
    expect(existsSync(path.join(project, "src/modules/README.md"))).toBe(true);
  });

  it("without fingerprints, still updates files equal to what the record gave and leaves edited ones", async () => {
    const project = await generate(express());
    await withoutFingerprints(project);
    await writeFile(path.join(project, "CLAUDE.md"), "Our own CLAUDE.md\n");
    await addFeature(project, "orders");
    const report = await sync(project);
    expect(report.files.find((file) => file.path === "AGENTS.md")?.action).toBe("update");
    expect(report.files.find((file) => file.path === "CLAUDE.md")?.action).toBe("skip");
    expect(report.notes.join(" ")).toContain("no praxis.fingerprints.json");
    expect(existsSync(path.join(project, "praxis.fingerprints.json"))).toBe(false);
    expect(await read(project, "CLAUDE.md")).toBe("Our own CLAUDE.md\n");
  });

  it("keeps a person's other edits to the record and leaves out folders that cannot be features", async () => {
    const project = await generate(express());
    const edited = await record(project);
    edited.commands.seed = "npm run seed";
    await writeFile(path.join(project, "praxis.architecture.json"), `${JSON.stringify(edited, null, 2)}\n`);
    await mkdir(path.join(project, "src/modules/Bad-Name"), { recursive: true });
    await mkdir(path.join(project, "src/modules/.cache"), { recursive: true });
    await addFeature(project, "orders");
    const report = await sync(project);
    expect(report.features.ignored).toEqual(["Bad-Name"]);
    expect(report.notes.join(" ")).toContain("src/modules/Bad-Name is not a feature");
    const after = await record(project);
    expect(after.features).toEqual(["orders"]);
    expect(after.commands.seed).toBe("npm run seed");
    // The edited record is the source: AGENTS.md lists the new command.
    expect(await read(project, "AGENTS.md")).toContain("npm run seed");
    // The record stays the person's edit: its fingerprint is not moved to the synced text.
    const checked = await doctor(project);
    const edits = checked.findings.find((finding) => finding.code === "files-edited");
    expect(edits?.details?.map((detail) => detail.file)).toContain("praxis.architecture.json");
    // Files written from the record are not template upgrades, even where the record was edited.
    expect(checked.findings.find((finding) => finding.code === "upgrade-available")).toBeUndefined();
    expect(checked.ok).toBe(true);
  });

  it("reports an invalid record in doctor, and sync refuses it", async () => {
    const project = await generate(express());
    await writeFile(path.join(project, "praxis.architecture.json"), "{ \"architectureVersion\": 1 }\n");
    const checked = await doctor(project);
    expect(checked.ok).toBe(false);
    expect(checked.findings.find((finding) => finding.code === "architecture-record-invalid")?.file).toBe("praxis.architecture.json");
    await expect(sync(project)).rejects.toThrow(/praxis\.architecture\.json is invalid/);
  });

  it("refuses a record whose root leaves the project and writes nothing outside it", async () => {
    const project = await generate(express());
    const parent = path.dirname(project);
    const before = await readdir(parent);
    const json = await record(project);
    await writeFile(path.join(project, "praxis.architecture.json"), `${JSON.stringify({ ...json, root: "../escaped" }, null, 2)}\n`);

    const checked = await doctor(project);
    expect(checked.ok).toBe(false);
    const invalid = checked.findings.find((finding) => finding.code === "architecture-record-invalid");
    expect(invalid?.message).toMatch(/root: must be a relative POSIX path inside the project/);
    await expect(sync(project)).rejects.toThrow(/root: must be a relative POSIX path inside the project/);
    await expect(sync(project, { force: true })).rejects.toThrow(/root: must be a relative POSIX path inside the project/);

    expect(existsSync(path.join(project, "../escaped"))).toBe(false);
    expect(await readdir(parent)).toEqual(before);
    // No staging folder is left in the project either.
    expect((await readdir(project)).filter((name) => name.startsWith(".praxis"))).toEqual([]);
  });

  it("checks every path it reads or writes is inside the project", () => {
    const root = path.resolve("/work/api");
    expect(insideProject(root, "src/modules/README.md", "file")).toBe(path.join(root, "src/modules/README.md"));
    expect(insideProject(root, "", "root")).toBe(root);
    expect(() => insideProject(root, "../escaped/AGENTS.md", "file")).toThrow(ArchitectureInputError);
    expect(() => insideProject(root, "src/../../escaped", "file")).toThrow(/points outside the project/);
    expect(() => insideProject(root, "/etc/passwd", "file")).toThrow(/points outside the project/);
    expect(insideProject(root, "..notes/README.md", "file")).toBe(path.join(root, "..notes/README.md"));
  });

  it("explains that a project without a record has nothing to sync", async () => {
    const project = await generateWithoutArchitectureRecord(proConfig("python-django", []));
    await expect(sync(project)).rejects.toBeInstanceOf(NoArchitectureRecordError);
    expect((await agentFileState(await loadProject(project, VERSION))).available).toBe(false);
  });
});

describe("praxiflow sync on the command line", () => {
  async function cli(args: string[], cwd: string) {
    const output: string[] = [];
    let code: number | undefined;
    let error: unknown;
    try {
      code = await runLifecycleCommand("sync", args, { write: (text) => output.push(text), cwd, praxisVersion: VERSION });
    } catch (caught) {
      error = caught;
    }
    return { code, error, text: output.join("\n") };
  }

  it("prints what it wrote, or the same report as JSON", async () => {
    const project = await generate(express());
    await addFeature(project, "orders");
    const dry = await cli(["--dry-run"], project);
    expect(dry.code).toBe(0);
    expect(dry.text).toContain("Would write 2 files:");
    expect(dry.text).toContain("~ AGENTS.md");
    expect(dry.text).toContain("Nothing was written (--dry-run).");
    const json = await cli(["--json"], project);
    const report = JSON.parse(json.text);
    expect(validateSync(report), JSON.stringify(validateSync.errors)).toBe(true);
    expect(report.written).toBe(true);
    const done = await cli([], project);
    expect(done.text).toContain("Every agent file is up to date with praxis.architecture.json.");
  });

  it("prints a JSON error with exit code 2 outside a project or without a record", async () => {
    const project = await generateWithoutArchitectureRecord(proConfig("python-django", []));
    const result = await cli(["--json"], project);
    expect(JSON.parse(result.text)).toMatchObject({ ok: false, error: { code: "no_architecture_record" } });
    expect((result.error as { exitCode: number }).exitCode).toBe(2);
    const outside = await cli(["--json"], path.dirname(project));
    expect(JSON.parse(outside.text)).toMatchObject({ ok: false, error: { code: "project_not_found" } });
    expect((outside.error as { exitCode: number }).exitCode).toBe(2);
    await expect(runLifecycleCommand("sync", ["extra"], { write: () => undefined, cwd: project })).rejects.toThrow(/Usage: praxiflow sync/);
  });
});
