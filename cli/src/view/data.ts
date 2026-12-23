import { readFile } from "node:fs/promises";
import path from "node:path";
import { planProject } from "../composer/compose";
import { praxisVersion } from "../config/record";
import { asConfigV4, resolveModules } from "../config/resolver";
import { layerForPath, STACK_DESCRIPTORS } from "../foundation";
import { parseDocument } from "../lifecycle/client/openapi";
import { DoctorFinding, runDoctor } from "../lifecycle/doctor";
import { isProvenanceFile, readFingerprints } from "../lifecycle/fingerprints";
import { displayModuleId } from "../lifecycle/modules";
import { defaultTemplatesRoot, findProjectRoot, loadProject } from "../lifecycle/project";
import { hasArchitectureRecord, readArchitectureRecord } from "../lifecycle/sync";

/**
 * What `praxiflow view` shows, assembled only from what the existing commands
 * and modules produce: praxis.config.json and praxis.architecture.json (as
 * status reads them), doctor --architecture, the fingerprints, the composition
 * plan (the environment variables each module declares) and the OpenAPI
 * contract. No new analysis: the dashboard draws these.
 *
 * Environment files are read for variable names only. A value is never kept,
 * so nothing here can send one.
 */

export const VIEW_DATA_VERSION = 1;

/** praxiflow view run outside a project; exit code 2, like the other project commands. */
export class ViewProjectError extends Error {
  readonly exitCode = 2;
  constructor(start: string) {
    super(
      `praxiflow view runs inside a project Praxis generated: there is no praxis.config.json in ${start} or the folders above it. ` +
        "cd into the project, or pass --project <dir>.",
    );
    this.name = "ViewProjectError";
  }
}

export interface ViewFinding {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  file: string | null;
  line: number | null;
  rule: string | null;
  fix: string | null;
  /** The layer the file is in, for architecture findings. */
  layer: string | null;
}

export interface ViewLayer {
  id: string;
  description: string;
  paths: string[];
  /** Other layers it may import (its own files always); "*" for any. */
  mayImport: string[];
  generators: string[];
}

export interface ViewEdge {
  from: string;
  to: string;
  /** "<layer>:public": only another feature's public files. */
  publicOnly: boolean;
}

export interface ViewRoute {
  method: string;
  path: string;
  operationId: string | null;
  summary: string | null;
}

export interface ViewEnvGroup {
  /** The module that declares the variables, as praxiflow add names it (capability.sentry, auth.jwt, server.express). */
  module: string;
  /** The .env.example that lists them, project-relative. */
  file: string;
  variables: Array<{ name: string; inEnv: boolean }>;
}

export interface ViewData {
  schemaVersion: typeof VIEW_DATA_VERSION;
  project: { name: string; root: string; writtenBy: string | null; runningVersion: string };
  /** server, serverless, or frontend for a project without a backend. */
  kind: "server" | "serverless" | "frontend";
  /** Display name of the backend ("TypeScript + Express"), or "Frontend only". */
  stack: string;
  backend: string | null;
  frontend: string | null;
  architecture: {
    /** True when the project has praxis.architecture.json; without it the rest is empty. */
    record: boolean;
    /** Folder of the backend ("" for the root): every layer path is relative to it. */
    root: string;
    layers: ViewLayer[];
    edges: ViewEdge[];
    /** The layer that holds feature modules and the folder they live in. */
    modules: { layer: string; root: string; features: string[] } | null;
    /** doctor --architecture's findings, with file, line, rule and fix. */
    violations: ViewFinding[];
    /** Said when part of the panel does not apply. */
    note: string | null;
  };
  health: {
    ok: boolean;
    errors: number;
    warnings: number;
    fingerprints: "valid" | "missing" | "invalid";
    files: {
      /** Files the fingerprints record. */
      tracked: number;
      /** Tracked files still exactly as Praxis wrote them. */
      untouched: number;
      edited: string[];
      /** Files today's templates write differently (praxiflow upgrade). */
      upgraded: string[];
    };
    /** doctor's errors and warnings that are not architecture findings. */
    problems: ViewFinding[];
    /** What verify runs here, or why it does not. */
    verify: { available: boolean; note: string | null };
  };
  api: {
    /** The OpenAPI contract, project-relative, or null. */
    contract: string | null;
    /** Why there are no routes, when there are none to list. */
    note: string | null;
    groups: Array<{ name: string; routes: ViewRoute[] }>;
    capabilities: string[];
    env: ViewEnvGroup[];
    /** .env files found next to the .env.example files, project-relative. */
    envFiles: string[];
  };
}

export interface ViewDataOptions {
  cwd?: string;
  praxisVersion?: string;
  templatesRoot?: string;
}

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "trace"] as const;

/** Resolves the project root, or throws ViewProjectError (exit code 2). */
export function viewProjectRoot(start: string): string {
  const root = findProjectRoot(path.resolve(start));
  if (!root) throw new ViewProjectError(path.resolve(start));
  return root;
}

export async function assembleViewData(options: ViewDataOptions = {}): Promise<ViewData> {
  const running = options.praxisVersion ?? praxisVersion();
  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const root = viewProjectRoot(options.cwd ?? process.cwd());
  const project = await loadProject(root, running);
  const v4 = asConfigV4(project.config);
  const backend = v4.backend;
  const backendId = backend ? (backend.architecture === "server" ? backend.stack : backend.platform) : null;
  const kind: ViewData["kind"] = backend?.architecture ?? "frontend";

  const recorded = await hasArchitectureRecord(root);
  const record = recorded ? (await readArchitectureRecord(root)).record : undefined;

  const doctor = await runDoctor({ cwd: root, praxisVersion: running, templatesRoot, architecture: true });
  const findings = doctor.findings.map((finding) => toViewFinding(finding, record));
  const violations = findings.filter((finding) => finding.code === "architecture");

  const layers: ViewLayer[] = record
    ? record.layers.map((layer) => ({
      id: layer.id,
      description: layer.description,
      paths: [...layer.paths],
      mayImport: [...layer.mayImport],
      generators: [...layer.generators],
    }))
    : [];
  const ids = new Set(layers.map((layer) => layer.id));
  const edges: ViewEdge[] = [];
  for (const layer of layers) {
    for (const target of layer.mayImport) {
      if (target === "*") continue;
      const [to, access] = target.split(":");
      if (!ids.has(to) || to === layer.id && access !== "public") continue;
      edges.push({ from: layer.id, to, publicOnly: access === "public" });
    }
  }

  const architectureNote = record
    ? null
    : kind === "frontend"
      ? "A frontend-only project has no backend layers, so there is no praxis.architecture.json to draw. doctor still checks the files below."
      : "This project has no praxis.architecture.json (it predates the record, or the file was removed). praxiflow upgrade adds it.";

  // Fingerprints: the same per-file classification doctor makes.
  const edited = new Set<string>();
  const upgraded = new Set<string>();
  for (const finding of doctor.findings) {
    if (finding.code === "files-edited") for (const item of finding.details ?? []) if (item.file) edited.add(item.file);
    if (finding.code === "upgrade-available") {
      for (const item of finding.details ?? []) if (item.code === "template-changed" && item.file) upgraded.add(item.file);
    }
  }
  const fingerprints = await readFingerprints(root, project.record);
  const tracked = fingerprints.status === "valid"
    ? Object.keys(fingerprints.fingerprints.files).filter((file) => !isProvenanceFile(file))
    : [];
  const untouched = tracked.filter((file) => !edited.has(file) && !upgraded.has(file)).length;

  const problems = findings.filter((finding) =>
    finding.code !== "architecture" && finding.severity !== "info");
  const errors = doctor.summary.errors;
  const warnings = doctor.summary.warnings;

  // The API: the OpenAPI contract the record names, grouped by its tags.
  const contractPath = record?.contracts.openapi
    ? path.posix.join(record.root, record.contracts.openapi)
    : null;
  let groups: ViewData["api"]["groups"] = [];
  let apiNote: string | null = null;
  if (contractPath) {
    try {
      const source = await readFile(path.join(root, ...contractPath.split("/")), "utf8");
      groups = routeGroups(parseDocument(source, contractPath) as Record<string, unknown>);
      if (groups.length === 0) apiNote = `${contractPath} lists no operations yet.`;
    } catch (error) {
      apiNote = `${contractPath} could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
  } else if (kind === "frontend") {
    apiNote = "A frontend-only project has no API of its own, so there are no routes to list.";
  } else if (kind === "serverless") {
    apiNote = `${backendId ? STACK_DESCRIPTORS[backendId].name : "This platform"} has no OpenAPI contract: clients call its functions through the platform's own client, so there are no routes to list.`;
  } else {
    apiNote = "praxis.architecture.json names no OpenAPI contract.";
  }

  const capabilities = record
    ? [...record.capabilities]
    : backend ? [...backend.capabilities.resolved] : [];
  const { env, envFiles } = await environment(root, project.config, templatesRoot);

  const verifyNote = kind === "frontend"
    ? "Runs the frontend's lint, typecheck and tests (--fast leaves out the runtime phase)."
    : "Runs the static checks and tests, without the runtime phase (--fast).";

  return {
    schemaVersion: VIEW_DATA_VERSION,
    project: { name: project.config.name, root, writtenBy: project.writtenBy ?? null, runningVersion: running },
    kind,
    stack: backendId ? STACK_DESCRIPTORS[backendId].name : "Frontend only",
    backend: backendId,
    frontend: v4.frontend ? `${v4.frontend.framework} (${v4.frontend.language})` : null,
    architecture: {
      record: Boolean(record),
      root: record?.root ?? "",
      layers,
      edges,
      modules: record
        ? { layer: record.moduleRules.layer, root: record.moduleRules.root, features: [...record.features] }
        : null,
      violations,
      note: architectureNote,
    },
    health: {
      ok: doctor.ok,
      errors,
      warnings,
      fingerprints: doctor.fingerprints,
      files: { tracked: tracked.length, untouched, edited: [...edited].sort(), upgraded: [...upgraded].sort() },
      problems,
      verify: { available: true, note: verifyNote },
    },
    api: { contract: contractPath, note: apiNote, groups, capabilities, env, envFiles },
  };
}

function toViewFinding(finding: DoctorFinding, record: Awaited<ReturnType<typeof readArchitectureRecord>>["record"] | undefined): ViewFinding {
  let layer: string | null = null;
  if (record && finding.code === "architecture" && finding.file) {
    const prefix = record.root ? `${record.root}/` : "";
    const inside = finding.file.startsWith(prefix) ? finding.file.slice(prefix.length) : finding.file;
    layer = layerForPath(record, inside)?.id ?? null;
  }
  return {
    severity: finding.severity,
    code: finding.code,
    message: finding.message,
    file: finding.file ?? null,
    line: finding.line ?? null,
    rule: finding.rule ?? null,
    fix: finding.fix ?? null,
    layer,
  };
}

/** Every operation in an OpenAPI document, grouped by its first tag (else its first path segment). */
export function routeGroups(document: Record<string, unknown>): ViewData["api"]["groups"] {
  const paths = (document.paths ?? {}) as Record<string, Record<string, unknown>>;
  const byGroup = new Map<string, ViewRoute[]>();
  for (const [route, item] of Object.entries(paths)) {
    if (!item || typeof item !== "object") continue;
    for (const method of HTTP_METHODS) {
      const operation = item[method] as Record<string, unknown> | undefined;
      if (!operation || typeof operation !== "object") continue;
      const tags = Array.isArray(operation.tags) ? operation.tags.filter((tag): tag is string => typeof tag === "string") : [];
      const group = tags[0] ?? route.split("/").filter(Boolean)[0] ?? "other";
      const routes = byGroup.get(group) ?? [];
      routes.push({
        method: method.toUpperCase(),
        path: route,
        operationId: typeof operation.operationId === "string" ? operation.operationId : null,
        summary: typeof operation.summary === "string" ? operation.summary : null,
      });
      byGroup.set(group, routes);
    }
  }
  return [...byGroup].sort(([a], [b]) => a.localeCompare(b)).map(([name, routes]) => ({ name, routes }));
}

/** The names of the variables a .env-style file sets. Values are not kept. */
export function envNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const name = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1];
    if (name) names.add(name);
  }
  return names;
}

/**
 * The variables each module declares (its manifest's env contribution, as
 * composition writes them to .env.example), and whether the .env beside that
 * .env.example sets each name.
 */
async function environment(
  root: string,
  config: Parameters<typeof planProject>[0],
  templatesRoot: string,
): Promise<{ env: ViewEnvGroup[]; envFiles: string[] }> {
  const modules = resolveModules(config, { templatesRoot });
  const plan = await planProject(config, modules, { templatesRoot });
  const byKey = new Map<string, ViewEnvGroup>();
  const present = new Map<string, Set<string> | null>();
  for (const item of plan.contributions) {
    if (item.kind !== "env") continue;
    const envFile = path.posix.join(path.posix.dirname(item.path), ".env");
    if (!present.has(envFile)) present.set(envFile, await readEnvNames(root, envFile));
    const names = present.get(envFile);
    const module = displayModuleId(item.module);
    const key = `${module}\u0000${item.path}`;
    const group = byKey.get(key) ?? { module, file: item.path, variables: [] };
    for (const line of item.lines) {
      const name = line.slice(0, line.indexOf("="));
      if (!name || group.variables.some((variable) => variable.name === name)) continue;
      group.variables.push({ name, inEnv: names?.has(name) ?? false });
    }
    byKey.set(key, group);
  }
  for (const group of byKey.values()) group.variables.sort((a, b) => a.name.localeCompare(b.name));
  const envFiles = [...present].filter(([, names]) => names !== null).map(([file]) => file).sort();
  return { env: [...byKey.values()], envFiles };
}

/** The names a project .env sets, or null when there is none. Only names leave this function. */
async function readEnvNames(root: string, file: string): Promise<Set<string> | null> {
  try {
    return envNames(await readFile(path.join(root, ...file.split("/")), "utf8"));
  } catch {
    return null;
  }
}
