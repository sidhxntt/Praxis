import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PraxisConfig, validateConfig } from "../../src/config/schema";
import { resolveProCapabilities, ProCapability } from "../../src/config/pro";
import { resolveModules } from "../../src/config/resolver";
import { generateProject } from "../../src/generator/generate";
import { readTree } from "../../src/lifecycle/tree";

export const VERSION = "9.9.9";

const roots: string[] = [];

export async function scratch(prefix = "praxis-lifecycle-"): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

export async function cleanupScratch(): Promise<void> {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}

export function flowConfig(overrides: Partial<Record<string, unknown>> = {}): PraxisConfig {
  return validateConfig({
    schemaVersion: 3,
    name: "app",
    projectType: "backend",
    language: "typescript",
    // Every server backend has PostgreSQL in 2.0.
    backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    deployment: [],
    packageManager: "npm",
    ...overrides,
  });
}

export function proConfig(
  stack: "python-django" | "go-gin",
  requested: ProCapability[],
  cloud?: "aws" | "azure" | "gcp",
): PraxisConfig {
  return validateConfig({
    schemaVersion: 3,
    name: "service",
    projectType: "pro-backend",
    pro: {
      stack,
      requestedCapabilities: requested,
      resolvedCapabilities: resolveProCapabilities(requested),
      ...(cloud ? { cloud } : {}),
    },
  });
}

/** Generates a project without install or git, as the given Praxis version. */
export async function generate(config: PraxisConfig, root?: string): Promise<string> {
  const cwd = root ?? await scratch();
  return generateProject(
    { ...config, installDependencies: false, initializeGit: false },
    { cwd, praxisVersion: VERSION },
  );
}

const DECISION_RECORD = /^docs\/decisions\/\d{4}-[a-z0-9-]+\.md$/;

/**
 * A project's files as text ("x" or "-" for the mode, then the contents), with
 * its decision history set aside: add keeps 0001 as generated and appends a
 * record for each architecture change (spec 10.6), so after add the records,
 * their fingerprints and the record's digest of the fingerprint file are the
 * only files that may differ from what create writes for the same choices.
 */
export async function withoutDecisionHistory(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const [file, value] of await readTree(root)) {
    if (DECISION_RECORD.test(file)) continue;
    let text = value.contents.toString("utf8");
    if (file === "praxis.fingerprints.json") {
      const parsed = JSON.parse(text) as { files: Record<string, unknown> };
      for (const key of Object.keys(parsed.files)) if (DECISION_RECORD.test(key)) delete parsed.files[key];
      text = JSON.stringify(parsed, null, 2);
    } else if (file === "praxis.config.json") {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      delete parsed.fingerprints;
      text = JSON.stringify(parsed, null, 2);
    }
    files[file] = `${value.executable ? "x" : "-"}${text}`;
  }
  return files;
}

/** The decision records of a project (docs/decisions/NNNN-*.md), by file name. */
export async function decisionRecords(root: string): Promise<Record<string, string>> {
  const records: Record<string, string> = {};
  for (const [file, value] of await readTree(root)) {
    if (DECISION_RECORD.test(file)) records[path.posix.basename(file)] = value.contents.toString("utf8");
  }
  return records;
}

/** Removes the fingerprints, as in a project generated before Praxis recorded them. */
export async function withoutFingerprints(project: string, recordChanges: Record<string, unknown> = {}): Promise<void> {
  await rm(path.join(project, "praxis.fingerprints.json"), { force: true });
  const recordPath = path.join(project, "praxis.config.json");
  const record = JSON.parse(await readFile(recordPath, "utf8"));
  delete record.fingerprints;
  await writeFile(recordPath, `${JSON.stringify({ ...record, ...recordChanges }, null, 2)}\n`);
}

const OLD = path.resolve(__dirname, "fixtures/praxis-1.4.4");

/**
 * A project as Praxis 1.4.4 left it: its praxis.config.json (schemaVersion 1
 * or 2, no praxisVersion, modules or fingerprints, run-time flags saved) and
 * the defective files exactly as the published 1.4.4 wrote them (F1 for an
 * Express backend with PostgreSQL, F2 for Django). The other files come from
 * today's templates.
 */
export async function oldProject(kind: "express-postgres" | "django"): Promise<string> {
  const project = kind === "django"
    ? await generate({ ...proConfig("python-django", []) })
    : await generate(flowConfig({
      name: "shop",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    }));
  await rm(path.join(project, "praxis.fingerprints.json"));
  await copyFile(path.join(OLD, `${kind}.praxis.config.json`), path.join(project, "praxis.config.json"));
  if (kind === "django") {
    await copyFile(path.join(OLD, "django.base.py"), path.join(project, "config/settings/base.py"));
  } else {
    await copyFile(path.join(OLD, "express-postgres.prisma.config.ts"), path.join(project, "prisma.config.ts"));
    await copyFile(path.join(OLD, "express-postgres.schema.prisma"), path.join(project, "prisma/schema.prisma"));
    // The 1.x Express layout: helpers in src/lib, no src/platform (Praxis 2.0 does not restructure it).
    await rm(path.join(project, "src/platform"), { recursive: true });
    await mkdir(path.join(project, "src/lib"), { recursive: true });
    await writeFile(path.join(project, "src/lib/env.ts"), "export function readPort(value: string | undefined): number {\n  return Number(value || 4000);\n}\n");
    // 1.4.4 had no postinstall script.
    const packagePath = path.join(project, "package.json");
    const packageJson = JSON.parse(await readFile(packagePath, "utf8"));
    delete packageJson.scripts.postinstall;
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  }
  return project;
}

/**
 * A project whose praxis.config.json is exactly what Praxis 1.4.6 wrote:
 * schema version 3 with projectType (and pro for a Pro backend), its
 * praxisVersion, the 1.x template modules and the fingerprints digest. The
 * files come from today's templates.
 */
export async function legacyRecordProject(
  config: PraxisConfig,
  writtenBy = "1.4.6",
): Promise<{ project: string; record: Record<string, unknown> }> {
  const project = await generate(config);
  const recordPath = path.join(project, "praxis.config.json");
  const generated = JSON.parse(await readFile(recordPath, "utf8")) as Record<string, unknown>;
  const { installDependencies: _install, initializeGit: _git, ...choices } = config as unknown as Record<string, unknown>;
  const record: Record<string, unknown> = {
    $schema: `https://unpkg.com/praxiflow@${writtenBy}/schema/praxis.config.schema.json`,
    schemaVersion: 3,
    praxisVersion: writtenBy,
    ...choices,
    modules: resolveModules(config),
    fingerprints: generated.fingerprints,
  };
  await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  return { project, record };
}

/**
 * A server project without praxis.architecture.json, as Praxis 1.x wrote them: since phase 3
 * every server stack gets the record, so the tests remove it from a fresh Django project.
 */
export async function generateWithoutArchitectureRecord(config: PraxisConfig): Promise<string> {
  const project = await generate(config);
  await rm(path.join(project, "praxis.architecture.json"));
  return project;
}
