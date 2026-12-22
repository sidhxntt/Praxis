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
} from "../foundation";
import { FEATURE_NAME } from "../foundation/record";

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
   * Feature modules the project already has, as its record lists them. doctor,
   * diff and add pass the project's own (recordedFeatures), so the record and
   * agent files they compose list the resources the generators added and match
   * the files the project has. Joined with the feature folders the templates
   * write (auth); without it, only those.
   */
  features?: readonly string[];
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
    features: [...new Set([...(await featureFolders(path.join(staging, root, "src/modules"))), ...(options.features ?? [])])],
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

/** Feature module folders under src/modules, sorted. */
async function featureFolders(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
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

/**
 * The `features` in a project's praxis.architecture.json, when it has a record
 * with a features list. Names that are not feature names are dropped (the
 * record's own checks report them); undefined when there is no record or it is
 * not JSON, so the foundation lists only the template's feature folders.
 */
export async function recordedFeatures(projectRoot: string): Promise<string[] | undefined> {
  let record: unknown;
  try {
    record = JSON.parse(await readFile(path.join(projectRoot, ARCHITECTURE_RECORD_FILE), "utf8"));
  } catch {
    return undefined;
  }
  const features = (record as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return undefined;
  return features.filter((feature): feature is string => typeof feature === "string" && FEATURE_NAME.test(feature));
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
