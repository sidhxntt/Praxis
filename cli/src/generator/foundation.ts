import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { appendReadmeSection, frameworkAgentFiles } from "../agentDocs";
import { code } from "../agentDocs/markdown";
import { CAPABILITY_IMPLICATIONS, Capability } from "../config/capabilities";
import { asConfigV4 } from "../config/resolver";
import { PraxisConfig } from "../config/schema";
import { PraxisConfigV4, ServerBackend } from "../config/v4";
import {
  ARCHITECTURE_RECORD_FILE,
  ArchitectureRecord,
  buildArchitectureRecord,
  DecisionReason,
  enforcementFiles,
  FIRST_DECISION_FILE,
  renderFoundationDocs,
  serializeArchitectureRecord,
  stackDescriptor,
} from "../foundation";

/**
 * foundation.core (spec 10.1, 10.5, 10.6): the architecture record and every
 * file written from it, in the composer's staging folder, so they are part of
 * the atomic publish and fingerprinted with the rest of the project:
 *
 *   praxis.architecture.json      the record (layers, rules, contracts, anchors, commands)
 *   AGENTS.md ARCHITECTURE.md CLAUDE.md
 *   <backend>/src/{modules,platform,http}/README.md   folder notes
 *   docs/decisions/0001-architecture.md + template.md
 *   <backend>/.dependency-cruiser.cjs                  the layer rules, from the record
 *
 * Express only in this build; Django, Gin and frontend-only projects keep the
 * agent files written as in 1.x (config/transition.ts PENDING).
 */

export const FOUNDATION_MODULE = "foundation.core";

export interface FoundationOptions {
  praxisVersion: string;
  /**
   * The date decision record 0001 carries (YYYY-MM-DD). Defaults to today, in
   * UTC (or SOURCE_DATE_EPOCH). doctor, diff and add pass the project's own,
   * so the foundation they compose matches the file the project has.
   */
  decisionDate?: string;
  /**
   * The project this foundation is composed for (doctor, diff, add). Its
   * feature folders become the record's features, so the agent files match
   * what praxiflow sync writes for it. A fresh project has none.
   */
  projectRoot?: string;
}

/** Does this module list compose foundation.core? */
export function composesFoundation(modules: readonly string[]): boolean {
  return modules.includes(FOUNDATION_MODULE);
}

export async function writeFoundation(staging: string, config: PraxisConfig, options: FoundationOptions): Promise<ArchitectureRecord> {
  const v4 = asConfigV4(config);
  const backend = v4.backend;
  if (backend?.architecture !== "server" || backend.stack !== "express") {
    throw new Error("foundation.core writes the architecture record for Express projects only in this build");
  }
  const root = v4.shape === "fullstack" ? "backend" : "";
  const record = buildArchitectureRecord({
    stack: "express",
    capabilities: backend.capabilities.resolved,
    features: await recordFeatures(staging, root, options.projectRoot),
    praxisVersion: options.praxisVersion,
    packageManager: v4.packageManager ?? "npm",
    root,
    frontend: v4.frontend ? (root ? "frontend" : "") : null,
  });
  const files: Record<string, string> = {
    [ARCHITECTURE_RECORD_FILE]: serializeArchitectureRecord(record),
    ...renderFoundationDocs(record, {
      projectName: v4.name,
      decision: { date: options.decisionDate ?? generationDate(), reasons: decisionReasons(v4, backend) },
    }),
  };
  for (const file of enforcementFiles(record)) {
    if (file.kind === "file") files[file.path] = file.contents;
  }
  for (const [file, contents] of Object.entries(frameworkAgentFiles(config))) files[file] = contents;
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(staging, ...file.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  await appendReadmeSection(staging, config, foundationReadmeSection(record), options.praxisVersion);
  return record;
}

/**
 * The record's features: the feature folders the composed modules write
 * (auth.self-hosted writes src/modules/auth), plus, for an existing project,
 * the ones it has, so the agent files match what praxiflow sync writes.
 */
async function recordFeatures(staging: string, root: string, projectRoot: string | undefined): Promise<string[]> {
  const rules = stackDescriptor("express").moduleRules;
  const composed = (await discoverFeatures(path.join(staging, root), rules)).features;
  if (!projectRoot) return composed;
  const own = (await discoverFeatures(path.join(projectRoot, root), rules)).features;
  return [...new Set([...composed, ...own])].sort();
}

/** A folder name that can be a feature: it becomes a folder and, on Django and Gin, a package name. */
export const FEATURE_FOLDER_NAME = /^[a-z][a-z0-9_]*$/;

export interface DiscoveredFeatures {
  /** Feature names, sorted. */
  features: string[];
  /** Folders under the modules root that cannot be features (the name is not a valid feature name). */
  ignored: string[];
}

/**
 * The feature folders of a backend: the folders directly under
 * `rules.root` (relative to `backendDirectory`), minus `rules.exclude`,
 * sorted. Folders whose names cannot be feature names (dot folders,
 * capitals, hyphens) are listed apart.
 */
export async function discoverFeatures(
  backendDirectory: string,
  rules: { root: string; exclude: readonly string[] },
): Promise<DiscoveredFeatures> {
  let entries;
  try {
    entries = await readdir(path.join(backendDirectory, ...rules.root.split("/").filter(Boolean)), { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return { features: [], ignored: [] };
    throw error;
  }
  const features: string[] = [];
  const ignored: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || rules.exclude.includes(entry.name)) continue;
    if (FEATURE_FOLDER_NAME.test(entry.name)) features.push(entry.name);
    else if (!entry.name.startsWith(".") && !entry.name.startsWith("_")) ignored.push(entry.name);
  }
  return { features: features.sort(), ignored: ignored.sort() };
}

/** Today's date in UTC, or the date of SOURCE_DATE_EPOCH (reproducible builds). */
export function generationDate(now: Date = new Date(), env: NodeJS.ProcessEnv = process.env): string {
  const epoch = env.SOURCE_DATE_EPOCH;
  const date = epoch && /^\d+$/.test(epoch) ? new Date(Number(epoch) * 1000) : now;
  return date.toISOString().slice(0, 10);
}

/** The date in a project's docs/decisions/0001-architecture.md, when it has one. */
export async function recordedDecisionDate(projectRoot: string): Promise<string | undefined> {
  try {
    const text = await readFile(path.join(projectRoot, ...FIRST_DECISION_FILE.split("/")), "utf8");
    return /^- Date: (\d{4}-\d{2}-\d{2})$/m.exec(text)?.[1];
  } catch {
    return undefined;
  }
}

const AUTH_CHOICES: Readonly<Record<ServerBackend["auth"]["provider"], string>> = {
  none: "No authentication",
  jwt: "Authentication: the API's own JWTs (auth.jwt)",
  clerk: "Authentication: Clerk (auth.clerk)",
  supabase: "Authentication: Supabase Auth (auth.supabase)",
};

/** Why each part of the architecture is there, as the plan states it. */
export function decisionReasons(config: PraxisConfigV4, backend: ServerBackend): DecisionReason[] {
  const chosen = (field: string) => `Chosen at generation (${code(`${field}`)} in ${code("praxis.config.json")})`;
  const reasons: DecisionReason[] = [
    { choice: "Server architecture, TypeScript + Express", reason: chosen("backend.stack") },
    {
      choice: "PostgreSQL with Prisma migrations",
      reason: "The one server database: migrations, idempotency keys, advisory locks and the readiness check are built on it",
    },
    { choice: AUTH_CHOICES[backend.auth.provider], reason: chosen("backend.auth") },
  ];
  const requested = new Set<Capability>(backend.capabilities.requested);
  if (backend.auth.provider === "jwt") requested.add("jwt-auth");
  for (const capability of backend.capabilities.resolved) {
    if (capability === "jwt-auth") continue;
    if (requested.has(capability)) {
      reasons.push({ choice: `Capability ${capability}`, reason: chosen("backend.capabilities.requested") });
      continue;
    }
    const by = backend.capabilities.resolved.filter((other) => CAPABILITY_IMPLICATIONS[other]?.includes(capability));
    reasons.push({ choice: `Capability ${capability}`, reason: by.length ? `Needed by ${by.join(", ")}` : "Implied by the selected capabilities" });
  }
  reasons.push({ choice: "Docker Compose for the local stack", reason: "Every server backend runs locally the way it deploys: the API image, PostgreSQL and a one-shot migrate job" });
  if (config.frontend) {
    reasons.push({ choice: `Frontend: ${config.frontend.framework} (${config.frontend.language})`, reason: chosen("frontend.framework") });
  }
  const targets = [...backend.deployment, ...(config.frontend?.deployment ?? []).filter((target) => !backend.deployment.includes(target))];
  for (const target of targets) reasons.push({ choice: `Deploy target ${target}`, reason: chosen("deployment") });
  return reasons;
}

function foundationReadmeSection(record: ArchitectureRecord): string {
  const praxis = `npx praxiflow@${record.praxisVersion}`;
  return `- ${code("AGENTS.md")} has the commands, the layer rules CI enforces, the \`@praxis:\` anchors and the generators to use. Coding agents such as Codex and Cursor read it automatically, and ${code("CLAUDE.md")} points Claude Code at it.
- ${code("ARCHITECTURE.md")} maps the layers, the request flow and the contracts; ${code(ARCHITECTURE_RECORD_FILE)} is the same architecture as data, and the agent files, the folder notes and ${code(record.enforcement.config)} are written from it.
- ${code("docs/decisions/")} records why the architecture is what it is; add a record when you change it.
- ${code(`${praxis} verify`)} runs the checks an agent should pass before it finishes; ${code(`${praxis} explain <path>`)} says what belongs in a file.
`;
}
