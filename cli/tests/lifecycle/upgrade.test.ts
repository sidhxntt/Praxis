import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";
import { fingerprintsDigest, readFingerprints, serializeFingerprints, sha256 } from "../../src/lifecycle/fingerprints";
import { readTree } from "../../src/lifecycle/tree";
import { runUpgrade, UpgradeReport, upgradeDecisionFile } from "../../src/lifecycle/upgrade";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { runDoctor } from "../../src/lifecycle/doctor";
import { cleanupScratch, flowConfig, generate, legacyRecordProject, proConfig, scratch, VERSION, withoutFingerprints } from "./helpers";

afterAll(cleanupScratch);

const OLDER = "9.0.0";
/** Files the project changed whose template did not change: nothing to upgrade. */
const UNCHANGED_EDITED = "src/http/router.ts";
const UNCHANGED_DELETED = "src/http/middleware/cors.ts";

async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const [file, value] of await readTree(root)) files[file] = value.contents.toString("utf8");
  return files;
}

/** Rewrites praxis.fingerprints.json with `change` applied, and the record's digest of it. */
async function editFingerprints(project: string, change: (files: Record<string, string | null>) => void): Promise<void> {
  const prints = await readFingerprints(project, JSON.parse(await readFile(path.join(project, "praxis.config.json"), "utf8")));
  if (prints.status !== "valid") throw new Error("fingerprints are not valid");
  const files = { ...prints.fingerprints.files };
  change(files);
  const text = serializeFingerprints({ praxisVersion: prints.fingerprints.praxisVersion, files });
  await writeFile(path.join(project, "praxis.fingerprints.json"), text);
  const recordPath = path.join(project, "praxis.config.json");
  const record = JSON.parse(await readFile(recordPath, "utf8"));
  record.fingerprints = fingerprintsDigest(text);
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
}

/**
 * An Express backend as an older Praxis (9.0.0) wrote it, against today's
 * templates (9.9.9): one file the old templates wrote differently and nobody
 * edited, one the project edited and one it deleted where the template changed,
 * one the project edited and one it deleted where the template did not change,
 * one the old templates did not write, and one the new templates no longer write.
 */
async function olderProject(): Promise<string> {
  const project = await generateProject(
    { ...flowConfig({ name: "shop" }), installDependencies: false, initializeGit: false },
    { cwd: await scratch(), praxisVersion: OLDER },
  );
  const old = "// as Praxis 9.0.0 wrote it\nexport {};\n";
  await writeFile(path.join(project, "src/http/errors.ts"), old);
  // Edited or deleted, and the old templates wrote them differently.
  await writeFile(path.join(project, "src/http/pagination.ts"), `${await readFile(path.join(project, "src/http/pagination.ts"), "utf8")}\n// mine\n`);
  await rm(path.join(project, "src/http/health.ts"));
  // Edited or deleted, and the template is the same in both versions.
  await writeFile(path.join(project, UNCHANGED_EDITED), `${await readFile(path.join(project, UNCHANGED_EDITED), "utf8")}\n// mine too\n`);
  await rm(path.join(project, UNCHANGED_DELETED));
  await rm(path.join(project, "src/http/validation.ts"));
  await writeFile(path.join(project, "src/retired.ts"), "export const retired = true;\n");
  await editFingerprints(project, (files) => {
    files["src/http/errors.ts"] = sha256(old);
    files["src/http/pagination.ts"] = sha256("// pagination as Praxis 9.0.0 wrote it\nexport {};\n");
    files["src/http/health.ts"] = sha256("// health as Praxis 9.0.0 wrote it\nexport {};\n");
    delete files["src/http/validation.ts"];
    files["src/retired.ts"] = sha256("export const retired = true;\n");
  });
  return project;
}

describe("praxiflow upgrade on a project with today's layout", () => {
  it("is up to date on a project this version wrote, and writes nothing", async () => {
    const project = await generate(flowConfig());
    const before = await snapshot(project);
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report).toMatchObject({ ok: true, schemaVersion: 1, status: "up-to-date", from: VERSION, to: VERSION, layout: "current", applied: [], manual: [], decisionRecord: null });
    expect(await snapshot(project)).toEqual(before);
  });

  it("applies only fingerprint-exact changes, lists the rest and appends a decision record", async () => {
    const project = await olderProject();
    const before = await snapshot(project);

    const planned = await runUpgrade({ cwd: project, praxisVersion: VERSION, dryRun: true });
    expect(planned.status).toBe("dry-run");
    // Deterministic (spec 11.3): the same project gives the same report.
    expect(await runUpgrade({ cwd: project, praxisVersion: VERSION, dryRun: true })).toEqual(planned);
    // --dry-run writes nothing.
    expect(await snapshot(project)).toEqual(before);

    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report.status).toBe("upgraded");
    expect(report.from).toBe(OLDER);
    const decision = upgradeDecisionFile(2, VERSION);
    expect(report.decisionRecord).toBe(decision);
    const actions = report.applied.map(({ path: file, action }) => [file, action]);
    expect(actions).toEqual(expect.arrayContaining([
      [decision, "create"],
      ["praxis.config.json", "update"],
      ["praxis.fingerprints.json", "update"],
      ["src/http/errors.ts", "update"],
      ["src/http/validation.ts", "create"],
    ]));
    // The other unedited files that change are the ones that name the Praxis version (agent files, the record).
    for (const [file] of actions.filter(([file]) => ![decision, "praxis.config.json", "praxis.fingerprints.json", "src/http/errors.ts", "src/http/validation.ts"].includes(file))) {
      expect(before[file], file).toContain(OLDER);
    }
    // The dry run listed the same changes.
    expect(planned.applied).toEqual(report.applied);
    expect(Object.fromEntries(report.manual.map((item) => [item.path, item.reason]))).toEqual({
      "src/http/health.ts": "deleted",
      "src/http/pagination.ts": "edited",
      "src/retired.ts": "removed-by-template",
    });
    // The project's own edits to files whose template did not change are not upgrade's to list.
    for (const file of [UNCHANGED_EDITED, UNCHANGED_DELETED]) {
      expect(report.applied.map((change) => change.path), file).not.toContain(file);
      expect(report.manual.map((item) => item.path), file).not.toContain(file);
    }

    const fresh = await snapshot(await generate(flowConfig({ name: "shop" })));
    const after = await snapshot(project);
    expect(after["src/http/errors.ts"]).toBe(fresh["src/http/errors.ts"]);
    expect(after["src/http/validation.ts"]).toBe(fresh["src/http/validation.ts"]);
    // Edited, deleted and retired files are left as they were.
    expect(after["src/http/pagination.ts"]).toBe(before["src/http/pagination.ts"]);
    expect(existsSync(path.join(project, "src/http/health.ts"))).toBe(false);
    expect(after["src/retired.ts"]).toBe(before["src/retired.ts"]);
    expect(after[decision]).toContain(`# 0002. Upgrade to Praxis ${VERSION}`);
    expect(after[decision]).toContain("`src/http/pagination.ts` (edited)");
    expect(after[decision]).toContain("`src/http/health.ts` (deleted)");
    expect(after[decision]).not.toContain(UNCHANGED_EDITED);
    expect(after[decision]).not.toContain(UNCHANGED_DELETED);
    expect(after[UNCHANGED_EDITED]).toBe(before[UNCHANGED_EDITED]);
    expect(existsSync(path.join(project, UNCHANGED_DELETED))).toBe(false);

    const record = JSON.parse(after["praxis.config.json"]);
    expect(record).toMatchObject({ schemaVersion: 4, praxisVersion: VERSION });
    expect(record.$schema).toContain(`praxiflow@${VERSION}/`);
    const prints = await readFingerprints(project, record);
    expect(prints.status).toBe("valid");
    if (prints.status === "valid") {
      expect(prints.fingerprints.praxisVersion).toBe(VERSION);
      expect(prints.fingerprints.files["src/http/errors.ts"]).toBe(sha256(fresh["src/http/errors.ts"]));
      expect(prints.fingerprints.files[decision]).toBe(sha256(after[decision]));
    }

    // Running it again changes nothing and still lists what needs a person.
    const again = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(again.status).toBe("up-to-date");
    expect(again.manual.map((item) => item.path)).toEqual(["src/http/health.ts", "src/http/pagination.ts", "src/retired.ts"]);
    expect(await snapshot(project)).toEqual(after);
    // doctor sees the upgraded project as written by this version.
    const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(doctor.findings.filter((finding) => finding.code === "version-older")).toEqual([]);
  });

  it("lists nothing for a person when only the project changed files whose template is the same", async () => {
    const project = await generate(flowConfig({ name: "shop" }));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, `${JSON.stringify({ ...record, praxisVersion: OLDER }, null, 2)}\n`);
    await writeFile(path.join(project, "src/http/errors.ts"), `${await readFile(path.join(project, "src/http/errors.ts"), "utf8")}\n// mine\n`);
    await rm(path.join(project, "src/http/health.ts"));

    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION, dryRun: true });
    expect(report).toMatchObject({ status: "dry-run", from: OLDER, layout: "current", manual: [] });
    const touched = report.applied.map((change) => change.path);
    expect(touched).not.toContain("src/http/errors.ts");
    expect(touched).not.toContain("src/http/health.ts");

    await runUpgrade({ cwd: project, praxisVersion: VERSION });
    const decision = await readFile(path.join(project, upgradeDecisionFile(2, VERSION)), "utf8");
    expect(decision).not.toContain("src/http/errors.ts");
    expect(decision).not.toContain("src/http/health.ts");
    expect(existsSync(path.join(project, "src/http/health.ts"))).toBe(false);
  });

  it("rewrites a schema version 3 record from Praxis 1.4.6 as version 4", async () => {
    const { project } = await legacyRecordProject(flowConfig(), "1.4.6");
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report.status).toBe("upgraded");
    expect(report.from).toBe("1.4.6");
    expect(report.notes.join("\n")).toContain("schema version 3");
    const record = JSON.parse(await readFile(path.join(project, "praxis.config.json"), "utf8"));
    expect(record).toMatchObject({ schemaVersion: 4, praxisVersion: VERSION, shape: "backend" });
    expect(record.projectType).toBeUndefined();
  });

  it("changes nothing without valid fingerprints, and says how to record them", async () => {
    const project = await generate(flowConfig());
    await withoutFingerprints(project, { praxisVersion: OLDER });
    const before = await snapshot(project);
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report).toMatchObject({ status: "needs-fingerprints", fingerprints: "missing", applied: [] });
    expect(report.next[0]).toContain("praxiflow doctor --fix");
    expect(await snapshot(project)).toEqual(before);
  });

  it("refuses a project a newer Praxis wrote, and --out on a project that upgrades in place", async () => {
    const project = await generate(flowConfig());
    await expect(runUpgrade({ cwd: project, praxisVersion: "1.0.0" })).rejects.toMatchObject({ name: "UpgradeUsageError", code: "project_newer", exitCode: 2 });
    await expect(runUpgrade({ cwd: project, praxisVersion: VERSION, out: "../elsewhere" })).rejects.toMatchObject({ name: "UpgradeUsageError", code: "usage" });
  });
});

/** An Express backend with the Praxis 1.x layout: helpers in src/lib, a route file, no src/platform. */
async function expressLayout1x(): Promise<string> {
  const project = await generate(flowConfig({ name: "shop" }));
  await rm(path.join(project, "src/platform"), { recursive: true });
  await mkdir(path.join(project, "src/lib"), { recursive: true });
  await mkdir(path.join(project, "src/routes"), { recursive: true });
  await writeFile(path.join(project, "src/lib/env.ts"), "export const port = Number(process.env.PORT ?? 4000);\n");
  await writeFile(path.join(project, "src/routes/orders.ts"), "export const orders = [];\n");
  await withoutFingerprints(project, { praxisVersion: "1.4.6" });
  return project;
}

describe("praxiflow upgrade on a Praxis 1.x layout", () => {
  it("explains the layout change, lists where the files go and changes nothing", async () => {
    const project = await expressLayout1x();
    const before = await snapshot(project);
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION, base: path.dirname(project) });
    expect(report).toMatchObject({ status: "layout-changed", layout: "1.x", from: "1.4.6", applied: [], manual: [] });
    expect(report.layoutChange?.stack).toBe("express");
    expect(report.layoutChange?.message).toContain("not restructured in place");
    expect(report.layoutChange?.command).toBe("praxiflow upgrade --out shop-2");
    const moves = Object.fromEntries(report.layoutChange!.moves.map((move) => [move.path, move.to]));
    expect(moves["src/lib/env.ts"]).toBe("src/config/index.ts");
    expect(moves["src/routes/orders.ts"]).toBe("src/modules/orders/routes.ts");
    expect(await snapshot(project)).toEqual(before);
  });

  it("recognises a 1.x Django layout and changes nothing in place", async () => {
    const project = await generate(proConfig("python-django", []));
    await rm(path.join(project, "core/platform"), { recursive: true });
    await writeFile(path.join(project, "core/middleware.py"), "class RequestIdMiddleware:\n    pass\n");
    await mkdir(path.join(project, "orders"), { recursive: true });
    await writeFile(path.join(project, "orders/views.py"), "def list_orders(request):\n    return None\n");
    await withoutFingerprints(project, { praxisVersion: "1.4.6" });
    const before = await snapshot(project);
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION, base: path.dirname(project) });
    expect(report).toMatchObject({ status: "layout-changed", layout: "1.x", applied: [] });
    expect(report.layoutChange?.stack).toBe("django");
    const moves = Object.fromEntries(report.layoutChange!.moves.map((move) => [move.path, move.to]));
    expect(moves["core/middleware.py"]).toBe("core/http/middleware.py");
    expect(moves["orders/views.py"]).toBe("modules/orders/views.py");
    expect(await snapshot(project)).toEqual(before);
    // A fresh 2.0 Django project upgrades in place.
    expect((await runUpgrade({ cwd: await generate(proConfig("python-django", [])), praxisVersion: VERSION })).layout).toBe("current");
  });

  it("with --out, generates a 2.0 project from the same configuration into a new folder", async () => {
    const project = await expressLayout1x();
    const before = await snapshot(project);
    const base = path.dirname(project);
    const planned = await runUpgrade({ cwd: project, praxisVersion: VERSION, base, out: "shop-2", dryRun: true });
    expect(planned.status).toBe("generated");
    expect(existsSync(path.join(base, "shop-2"))).toBe(false);

    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION, base, out: "shop-2" });
    expect(report.status).toBe("generated");
    expect(report.layoutChange?.out).toBe(path.join(base, "shop-2"));
    const record = JSON.parse(await readFile(path.join(base, "shop-2", "praxis.config.json"), "utf8"));
    expect(record).toMatchObject({ schemaVersion: 4, name: "shop", shape: "backend" });
    expect(existsSync(path.join(base, "shop-2", "src/platform/lifecycle.ts"))).toBe(true);
    expect(await snapshot(project)).toEqual(before);
    // A folder that exists is never written into.
    await expect(runUpgrade({ cwd: project, praxisVersion: VERSION, base, out: "shop-2" })).rejects.toMatchObject({ name: "UpgradeDestinationError", exitCode: 4 });
  });
});

describe("praxiflow upgrade on a project with Terraform", () => {
  const HELD = ["infra/terraform/main.tf", "infra/terraform/edge.tf", "k8s/base/service.yaml", "k8s/base/network-policy.yaml", ".checkov.yaml"];

  /** A project an older Praxis wrote, with infrastructure files its templates wrote differently and nobody edited. */
  async function applied(config: Parameters<typeof generate>[0], held: string[], created: string): Promise<string> {
    const project = await generateProject({ ...config, installDependencies: false, initializeGit: false }, { cwd: await scratch(), praxisVersion: OLDER });
    for (const file of held) await writeFile(path.join(project, file), `# ${file} as Praxis 9.0.0 wrote it\n`);
    await rm(path.join(project, created));
    await editFingerprints(project, (files) => {
      for (const file of held) files[file] = sha256(`# ${file} as Praxis 9.0.0 wrote it\n`);
      delete files[created];
    });
    return project;
  }

  it("leaves unedited infrastructure files alone, adds none, and says why", async () => {
    const created = "infra/terraform/versions.tf";
    const project = await applied(proConfig("go-gin", ["terraform"], "aws"), HELD, created);
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report.status).toBe("upgraded");
    for (const file of HELD) expect(await readFile(path.join(project, file), "utf8")).toBe(`# ${file} as Praxis 9.0.0 wrote it\n`);
    expect(existsSync(path.join(project, created))).toBe(false);
    expect(report.applied.map((change) => change.path).filter((file) => /^(infra|k8s)\//.test(file))).toEqual([]);
    expect(report.manual.map((item) => [item.path, item.reason])).toEqual([...HELD, created].sort().map((file) => [file, "infrastructure"]));
    expect(report.notes.join("\n")).toContain("6 infrastructure files");
    expect(report.notes.join("\n")).toContain("terraform plan");

    // It stays listed, and doctor does not call it a problem.
    const again = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(again.status).toBe("up-to-date");
    expect(again.manual).toEqual(report.manual);
    expect(again.notes.join("\n")).toContain("6 infrastructure files");
    const doctor = await runDoctor({ cwd: project, praxisVersion: VERSION });
    expect(doctor.findings.map((finding) => finding.code)).toContain("upgrade-available");
  });

  it("does the same in the backend folder of a full-stack project", async () => {
    const file = "backend/infra/terraform/main.tf";
    const project = await applied(parseConfigV4({
      schemaVersion: 4, name: "shop", shape: "fullstack", packageManager: "npm", frontend: { framework: "next" },
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, capabilities: { requested: [] }, infrastructure: { kubernetes: true, terraform: "gcp" } },
    }) as never, [file], "backend/k8s/base/service.yaml");
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION, dryRun: true });
    expect(report.manual.map((item) => item.path)).toEqual(expect.arrayContaining([file, "backend/k8s/base/service.yaml"]));
    expect(report.applied.map((change) => change.path)).not.toContain(file);
  });

  it("still upgrades the manifests of a project without Terraform", async () => {
    const file = "k8s/base/service.yaml";
    const project = await applied(proConfig("go-gin", ["kubernetes"]), [file], "k8s/base/network-policy.yaml");
    const report = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(report.manual).toEqual([]);
    expect(await readFile(path.join(project, file), "utf8")).toContain("kind: Service");
    expect(existsSync(path.join(project, "k8s/base/network-policy.yaml"))).toBe(true);
  });
});

describe("praxiflow upgrade on the command line", () => {
  async function cli(args: string[], cwd: string): Promise<{ code: number | "thrown"; text: string }> {
    const output: string[] = [];
    let code: number | "thrown";
    try {
      code = await runLifecycleCommand("upgrade", args, { write: (text) => output.push(text), cwd, praxisVersion: VERSION });
    } catch {
      code = "thrown";
    }
    return { code, text: output.join("\n") };
  }

  it("prints the report, or one JSON document", async () => {
    const project = await olderProject();
    const text = await cli(["--dry-run"], project);
    expect(text.code).toBe(0);
    expect(text.text).toContain("praxiflow upgrade --dry-run: . from Praxis 9.0.0 to Praxis 9.9.9. Nothing was written.");
    expect(text.text).toContain("~ src/http/errors.ts");
    expect(text.text).toContain("src/http/pagination.ts  (edited)");
    const json = await cli(["--dry-run", "--json"], project);
    const report = JSON.parse(json.text) as UpgradeReport;
    expect(report.status).toBe("dry-run");
  });

  it("prints a JSON error document with --json", async () => {
    const outside = await scratch();
    const failed = await cli(["--json"], outside);
    expect(failed.code).toBe("thrown");
    expect(JSON.parse(failed.text)).toMatchObject({ ok: false, error: { code: "project_not_found" } });
  });
});

describe("praxiflow upgrade across the release that finds a passed-in database", () => {
  const RULE = "database-outside-repository";
  const record = async (project: string) => JSON.parse(await readFile(path.join(project, "praxis.architecture.json"), "utf8")) as { praxisVersion: string; upgradedFrom?: string };
  const report = async (project: string, praxisVersion: string) => {
    const doctor = await runDoctor({ cwd: project, praxisVersion, architecture: true });
    return { ok: doctor.ok, severities: doctor.findings.filter((finding) => finding.rule === RULE).map((finding) => finding.severity), codes: doctor.findings.map((finding) => finding.code) };
  };
  async function withPassedDatabase(praxisVersion: string): Promise<string> {
    const project = await generateProject({ ...flowConfig({ name: "shop" }), installDependencies: false, initializeGit: false }, { cwd: await scratch(), praxisVersion });
    await mkdir(path.join(project, "src/modules/orders"), { recursive: true });
    await writeFile(path.join(project, "src/modules/orders/index.ts"), "export const list = (db: { $queryRaw: unknown }) => db.$queryRaw;\n");
    await writeFile(path.join(project, "src/modules/orders/orders.test.ts"), "export {};\n");
    return project;
  }

  it("keeps it a warning in the upgraded project, so its CI does not fail, until upgradedFrom is removed", async () => {
    const project = await withPassedDatabase("2.6.0");
    const upgraded = await runUpgrade({ cwd: project, praxisVersion: "2.7.0" });
    expect(upgraded.notes.join("\n")).toContain("upgradedFrom");
    expect(await record(project)).toMatchObject({ praxisVersion: "2.7.0", upgradedFrom: "2.6.0" });
    const doctor = await report(project, "2.7.0");
    expect(doctor.severities).toEqual(["warning"]);
    // The field is the project's own: neither doctor nor a second upgrade calls it drift.
    expect((await runUpgrade({ cwd: project, praxisVersion: "2.7.0", dryRun: true })).applied).toEqual([]);
    await runUpgrade({ cwd: project, praxisVersion: "2.8.0" });
    expect(await record(project)).toMatchObject({ praxisVersion: "2.8.0", upgradedFrom: "2.6.0" });

    const { upgradedFrom: _, ...rest } = await record(project);
    await writeFile(path.join(project, "praxis.architecture.json"), `${JSON.stringify(rest, null, 2)}\n`);
    expect((await report(project, "2.8.0")).severities).toEqual(["error"]);
  });

  it("is an error in a project the release generated, which has no such field", async () => {
    const project = await withPassedDatabase("2.7.0");
    expect(await record(project)).not.toHaveProperty("upgradedFrom");
    expect(await report(project, "2.7.0")).toMatchObject({ ok: false, severities: ["error"] });
  });
});
