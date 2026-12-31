import { readFile } from "node:fs/promises";
import path from "node:path";
import { planProject } from "../composer/compose";
import { praxisVersion } from "../config/record";
import { asConfigV4, resolveModules } from "../config/resolver";
import { layerForPath, STACK_DESCRIPTORS } from "../foundation";
import { parseDocument } from "../lifecycle/client/openapi";
import { readProjectFiles } from "../lifecycle/architecture";
import { runDiff } from "../lifecycle/diff";
import { DoctorFinding, runDoctor } from "../lifecycle/doctor";
import { isProvenanceFile, readFingerprints } from "../lifecycle/fingerprints";
import { displayModuleId } from "../lifecycle/modules";
import { defaultTemplatesRoot, findProjectRoot, loadProject, ProjectNotFoundError } from "../lifecycle/project";
import { runStatus, StatusReport } from "../lifecycle/status";
import { hasArchitectureRecord, readArchitectureRecord } from "../lifecycle/sync";
import { runUpgrade } from "../lifecycle/upgrade";
import { ACTIVITY_DAYS, Commit, readActivity } from "./activity";
import { describeFeatures, featureOfRoutes, placeOfFile, serverlessParts } from "./features";
import { HistorySnapshot, VIEW_DATA_VERSION, ViewCommit, ViewData, ViewEdge, ViewEnvGroup, ViewFinding, ViewLayer, ViewRoute } from "./types";

/**
 * What `praxiflow view` shows, assembled only from what the existing commands
 * and modules produce: praxis.config.json and praxis.architecture.json,
 * status, doctor --architecture, diff --stat, upgrade --dry-run, the
 * fingerprints, the composition plan (the environment variables each module
 * declares), the OpenAPI contract and Git's log. No new analysis: the
 * dashboard draws these.
 *
 * Environment files are read for variable names only. A value is never kept,
 * so nothing here can send one.
 */

export * from "./types";

export interface ViewDataOptions {
  cwd?: string;
  praxisVersion?: string;
  templatesRoot?: string;
}

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "trace"] as const;

/** Resolves the project root, or throws ProjectNotFoundError (exit code 2). */
export function viewProjectRoot(start: string): string {
  const root = findProjectRoot(path.resolve(start));
  if (!root) throw new ProjectNotFoundError(start);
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

  const common = { cwd: root, praxisVersion: running, templatesRoot };
  const [doctor, status, changes, upgrade, git, files] = await Promise.all([
    runDoctor({ ...common, architecture: true }),
    runStatus(common),
    changesSinceGeneration(common),
    plannedUpgrade(common),
    readActivity(root),
    record ? readProjectFiles(root) : new Map<string, string>(),
  ]);
  const findings = doctor.findings.map((finding) => toViewFinding(finding, record));
  const violations = findings.filter((finding) => finding.code === "architecture" && finding.severity !== "info");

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
  const notes = findings.filter((finding) =>
    finding.severity === "info" && finding.code !== "files-edited" && finding.code !== "upgrade-available");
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
  const { functions, tables } = record ? serverlessParts(record, files) : { functions: [], tables: [] };
  if (record) {
    const served = featureOfRoutes(record, files, groups);
    for (const group of groups) for (const route of group.routes) route.feature = served.get(`${route.method} ${route.path}`) ?? null;
  }
  const features = record
    ? describeFeatures({ record, files, groups, functions, findings: [...violations, ...problems], changed: changes.entries.map((entry) => entry.path), commits: git.commits })
    : [];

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
    facts: configFacts(v4),
    next: nextStep(status, violations),
    features,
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
      notes,
      fixes: doctor.fixes.filter((fix) => fix.status === "planned").map(({ file, detail }) => ({ file, detail })),
      verify: { available: true, note: verifyNote },
    },
    api: { contract: contractPath, note: apiNote, groups, functions, tables, capabilities, env, envFiles },
    changes: { ...changes, excluded: [...(v4.exclude ?? [])] },
    agentFiles: status.agentFiles,
    addable: status.addable,
    upgrade: { ...status.upgrade, ...upgrade },
    activity: { ...git, days: ACTIVITY_DAYS, commits: git.commits.map((commit) => describeCommit(commit, record)) },
  };
}

/** The counts the history keeps of one look at the project. */
export function snapshotOf(data: ViewData): Omit<HistorySnapshot, "at"> {
  return {
    errors: data.health.errors,
    warnings: data.health.warnings,
    findings: data.architecture.violations.length,
    problems: data.health.problems.length,
    edited: data.health.fingerprints === "valid" ? data.health.files.edited.length : null,
    missingEnv: data.api.env.reduce((count, group) => count + group.variables.filter((variable) => !variable.inEnv).length, 0),
    features: data.features.length,
    operations: data.api.groups.reduce((count, group) => count + group.routes.length, 0) + data.api.functions.length,
  };
}

/** status does not run the architecture rules, so a broken one comes before "everything is in place" and before an upgrade. */
function nextStep(status: StatusReport, violations: readonly ViewFinding[]): ViewData["next"] {
  const broken = violations.filter((finding) => finding.severity === "error").length;
  if (broken > 0 && status.doctor.errors === 0 && !/^npx /.test(status.next.command)) {
    return {
      command: "praxiflow doctor --architecture",
      reason: `${broken === 1 ? "1 place breaks" : `${broken} places break`} the architecture rules; each finding says how to fix it.`,
    };
  }
  return status.next;
}

function configFacts(config: ReturnType<typeof asConfigV4>): ViewData["facts"] {
  const { backend, frontend } = config;
  const list = (items: readonly string[]) => (items.length ? items.join(", ") : "none");
  const facts: ViewData["facts"] = [{ label: "Shape", value: config.shape }];
  const fact = (label: string, value: string | null | undefined) => {
    if (value) facts.push({ label, value });
  };
  if (backend) {
    fact("Backend", STACK_DESCRIPTORS[backend.architecture === "server" ? backend.stack : backend.platform].name);
    if (backend.architecture === "server") fact("Database", backend.database);
    fact("Sign-in", [backend.auth.provider, backend.auth.social && "social", backend.auth.fineGrained && "roles and permissions"].filter(Boolean).join(", "));
    if (backend.architecture === "server") {
      fact("Deployment", list(backend.deployment));
      fact("Infrastructure", list([backend.infrastructure.kubernetes ? "Kubernetes" : "", backend.infrastructure.terraform ? `Terraform (${backend.infrastructure.terraform})` : ""].filter(Boolean)));
    } else {
      fact("Environments", list(backend.environments));
    }
  }
  if (frontend) {
    fact("Frontend", `${frontend.framework} (${frontend.language})`);
    fact("Styling", frontend.styling);
    fact("Landing page", frontend.ui.mode === "template" ? frontend.ui.style : "starter page");
    fact("Frontend deployment", list(frontend.deployment));
  }
  if (config.packageManager) fact("Package manager", [config.packageManager, config.packageManagerVersion].filter(Boolean).join(" "));
  return facts;
}

/** diff --stat. The page still opens when it cannot run. */
async function changesSinceGeneration(options: { cwd: string; praxisVersion: string; templatesRoot: string }): Promise<Omit<ViewData["changes"], "excluded">> {
  try {
    const report = await runDiff({ ...options, stat: true });
    return {
      entries: report.entries.map(({ path: file, status, additions, deletions, binary, secret }) =>
        ({ path: file, status, additions, deletions, binary, secret: secret === true })),
      lockfiles: report.lockfiles,
      note: report.versionNote ?? null,
    };
  } catch (error) {
    return { entries: [], lockfiles: [], note: `praxiflow diff could not run: ${messageOf(error)}` };
  }
}

/** upgrade --dry-run, which refuses a project written by a newer Praxis. */
async function plannedUpgrade(options: { cwd: string; praxisVersion: string; templatesRoot: string }): Promise<Pick<ViewData["upgrade"], "applied" | "manual" | "notes">> {
  try {
    const { applied, manual, notes, layoutChange } = await runUpgrade({ ...options, dryRun: true });
    return { applied, manual, notes: layoutChange ? [layoutChange.message, ...notes] : notes };
  } catch (error) {
    return { applied: [], manual: [], notes: [messageOf(error)] };
  }
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function describeCommit(commit: Commit, record: Parameters<typeof placeOfFile>[0]): ViewCommit {
  const places = commit.files.map((file) => placeOfFile(record, file));
  const names = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => value !== null))].sort();
  return {
    hash: commit.hash,
    at: commit.at,
    author: commit.author,
    subject: commit.subject,
    files: commit.files.length,
    features: names(places.map((place) => place.feature)),
    layers: names(places.map((place) => place.layer)),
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
