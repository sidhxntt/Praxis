import path from "node:path";
import { CAPABILITY_DETAILS, questionFor } from "../cli/catalog";
import { columns, displayPath, wrapWords } from "../cli/text";
import { Capability, CAPABILITY_IMPLICATIONS, isCapability } from "../config/capabilities";
import { BackendV4, impliedBy, parseConfigV4, PraxisConfigV4 } from "../config/v4";
import { UI_STYLES } from "../ui/catalog";
import type { PlanResult } from "../cli/project";
import { backendKind, pendingEntry } from "../config/transition";

/*
 * The plan screen (spec 11.2): what a run will write, before anything is
 * written. The interactive builder shows it above its last question, and
 * --dry-run prints the same lines. Built from a dry composition
 * (cli/project.ts planProject), so the tree is the project's real one.
 */

export interface PlannedModule {
  id: string;
  /** One line on what the module adds. */
  summary: string;
  /** Why a module nobody asked for is there: "needed by Background jobs". */
  reason?: string;
}

export interface PlanModel {
  name: string;
  /** The destination as a person types it from the current folder. */
  folder: string;
  files: readonly string[];
  modules: PlannedModule[];
  /** The commands Praxis runs after writing the files. */
  commands: string[];
  /** The package manager and the exact release the project pins. */
  packageManager: string;
  warnings: string[];
}

/** One line, short enough to sit beside the module ID in 80 columns. */
const SUMMARIES: Readonly<Record<string, string>> = {
  "workspace.fullstack": "One repository: frontend/ and backend/",
  "server.express": "Express + TypeScript API, production baseline",
  "server.django": "Django REST API, production baseline",
  "server.gin": "Gin API in Go, production baseline",
  "serverless.convex": "Convex functions, schema, auth, rate limits",
  "serverless.supabase": "Supabase migrations, RLS, Edge Functions",
  "database.postgres": "PostgreSQL with migrations",
  "auth.jwt": "Email and password accounts, JWT tokens",
  "auth.clerk": "Clerk sign-in, verified by the API",
  "auth.supabase": "Supabase Auth sign-in, verified by the API",
  "auth.social": "Social sign-in (Google, GitHub, ...)",
  "auth.fine-grained": "Roles and per-object permissions",
  "infra.compose": "Docker Compose for the API and its services",
  "infra.kubernetes": "Kubernetes manifests",
  "infra.terraform.shared": "Terraform shared by every cloud",
  "infra.terraform.aws": "Terraform: managed cluster and database, AWS",
  "infra.terraform.azure": "Terraform: managed cluster and database, Azure",
  "infra.terraform.gcp": "Terraform: managed cluster and database, GCP",
  "foundation.core": "Architecture record, agent files, checks",
  "foundation.design": "Design skills, agent guides, design decisions",
  "styling.tailwind-shadcn": "Tailwind CSS with shadcn/ui",
  "deployment.docker": "Production images for any host",
  "deployment.vercel": "Vercel configuration",
  "deployment.netlify": "Netlify configuration",
  "deployment.railway": "Railway, migrations before each deploy",
  "deployment.render": "Render blueprint, migrations before each deploy",
};

/** One line on what a module adds. */
export function moduleSummary(id: string): string {
  if (SUMMARIES[id]) return SUMMARIES[id];
  const [family, rest] = [id.slice(0, id.indexOf(".")), id.slice(id.indexOf(".") + 1)];
  if (family === "capability" && isCapability(rest)) return CAPABILITY_DETAILS[rest][0];
  if (family === "frontend") {
    const framework = questionFor("framework").values.find((item) => item.value === rest);
    return framework ? `${framework.label} app` : id;
  }
  if (family === "ui") {
    const style = UI_STYLES.find((item) => item.id === rest);
    return style ? `${style.label} landing-page template` : id;
  }
  return id;
}

/** The capability a module stands for, when it stands for one. */
function capabilityOf(id: string, backend: BackendV4): Capability | undefined {
  if (id.startsWith("capability.")) {
    const capability = id.slice("capability.".length);
    return isCapability(capability) ? capability : undefined;
  }
  if (id === "auth.jwt") return "jwt-auth";
  if (id === "auth.social") return "social-auth";
  if (id === "auth.fine-grained") return "fine-grained-auth";
  if (id === "infra.kubernetes") return "kubernetes";
  if (id.startsWith("infra.terraform.") && backend.architecture === "server" && backend.capabilities.resolved.includes("terraform")) {
    return "terraform";
  }
  return undefined;
}

/** Why each module is in the plan when no answer asked for it directly. */
function reasonFor(id: string, record: PraxisConfigV4): string | undefined {
  const backend = record.backend;
  if (!backend) return undefined;
  if (id === "database.postgres" || id === "infra.compose") return "on every server backend";
  const capability = capabilityOf(id, backend);
  if (!capability) return undefined;
  // Nothing to explain when an answer chose it.
  if (!impliedBy(capability, backend)) return undefined;
  // Name what needs it directly (Redis: background jobs), not the answer at the end of the chain.
  const parent = backend.capabilities.resolved.find((item) =>
    item !== capability && (CAPABILITY_IMPLICATIONS[item] ?? []).includes(capability));
  return `needed by ${CAPABILITY_DETAILS[parent ?? impliedBy(capability, backend)!][0]}`;
}

function packageManagerText(record: PraxisConfigV4): string {
  if (record.packageManager) {
    const version = record.packageManagerVersion ? ` ${record.packageManagerVersion}` : "";
    return `${record.packageManager}${version} (pinned in package.json)`;
  }
  const stack = record.backend?.architecture === "server" ? record.backend.stack : undefined;
  return stack === "django" ? "PDM (Python), locked in pdm.lock" : "Go modules, locked in go.sum";
}

/** The plan from a dry composition's result. */
export function planModel(result: PlanResult, cwd: string): PlanModel {
  const record = parseConfigV4(result.config);
  return {
    name: result.projectName,
    folder: `${displayPath(result.destination, cwd)}${path.sep}`,
    files: result.files,
    modules: result.modules.map((id) => {
      const reason = reasonFor(id, record);
      // foundation.core writes the architecture record for every backend; a
      // frontend-only project gets the agent files as in 1.x (config/transition.ts).
      const summary = pendingEntry(id, backendKind(record))?.skip ? "AGENTS.md, ARCHITECTURE.md and CLAUDE.md" : moduleSummary(id);
      return { id, summary, ...(reason ? { reason } : {}) };
    }),
    commands: result.commands.map((step) => [step.command, ...step.args].join(" ")),
    packageManager: packageManagerText(record),
    warnings: [...result.warnings],
  };
}

/* ---------------------------------------------------------------------------
 * The folder tree
 * ------------------------------------------------------------------------- */

interface Directory {
  name: string;
  directories: Map<string, Directory>;
  files: string[];
  total: number;
}

function newDirectory(name: string): Directory {
  return { name, directories: new Map(), files: [], total: 0 };
}

function buildTree(files: readonly string[]): Directory {
  const root = newDirectory("");
  for (const file of files) {
    const parts = file.split("/");
    let directory = root;
    directory.total += 1;
    for (const part of parts.slice(0, -1)) {
      let child = directory.directories.get(part);
      if (!child) {
        child = newDirectory(part);
        directory.directories.set(part, child);
      }
      child.total += 1;
      directory = child;
    }
    directory.files.push(parts.at(-1)!);
  }
  return root;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Root folders shown as one line: the design kit's skills (foundation.design) are not the project's code. */
const FOLDED_FOLDERS: ReadonlySet<string> = new Set([".claude"]);

/**
 * The project's folders, three levels deep, each with how many files it
 * holds. A folder whose only content is one folder is shown as one path
 * (.github/workflows/). The root's own files are summarised on the last line.
 */
export function renderTree(files: readonly string[], rootName: string, maxDepth = 3, width = 80): string[] {
  const root = buildTree(files);
  const rows: Array<[string, string]> = [[`${rootName}/`, plural(root.total, "file")]];
  const walk = (directory: Directory, prefix: string, depth: number) => {
    const children = [...directory.directories.values()].sort((a, b) => a.name.localeCompare(b.name));
    const rootFiles = depth === 1 ? [...directory.files].sort() : [];
    children.forEach((child, index) => {
      let shown = child;
      let label = `${child.name}/`;
      while (shown.files.length === 0 && shown.directories.size === 1) {
        shown = [...shown.directories.values()][0];
        label += `${shown.name}/`;
      }
      const last = index === children.length - 1 && rootFiles.length === 0;
      rows.push([`${prefix}${last ? "└── " : "├── "}${label}`, plural(shown.total, "file")]);
      if (depth < maxDepth && !(depth === 1 && FOLDED_FOLDERS.has(child.name))) walk(shown, `${prefix}${last ? "    " : "│   "}`, depth + 1);
    });
    if (rootFiles.length) {
      const names = rootFiles.join(", ");
      const room = Math.max(20, width - prefix.length - 4 - 22);
      const listed = names.length > room ? `${names.slice(0, room - 1).replace(/,?\s*[^,]*$/, "")}, …` : names;
      rows.push([`${prefix}└── ${plural(rootFiles.length, "file")}`, listed]);
    }
  };
  walk(root, "", 1);
  return columns(rows, 2);
}

/* ---------------------------------------------------------------------------
 * The plan as lines (no ANSI codes)
 * ------------------------------------------------------------------------- */

export function renderPlan(plan: PlanModel, width = 80): string[] {
  const indent = (lines: string[]) => lines.map((line) => `  ${line}`);
  const moduleRows: Array<[string, string]> = plan.modules.map((item) => [
    item.id,
    item.reason ? `${item.summary} — ${item.reason}` : item.summary,
  ]);
  return [
    ...columns([
      ["Folder", plan.folder],
      ["Package manager", plan.packageManager],
    ], 2, width - 2),
    "",
    "Project tree",
    ...indent(renderTree(plan.files, plan.name, 3, width - 2)),
    "",
    "Modules",
    ...indent(columns(moduleRows, 2, width - 4)),
    "",
    "Commands that will run",
    ...indent(plan.commands.length ? plan.commands : ["none (no install, no git init)"]),
    ...(plan.warnings.length
      ? ["", "Notes", ...plan.warnings.flatMap((warning) => wrapWords(warning, width - 4).map((line, index) => `${index ? "    " : "  - "}${line}`))]
      : []),
  ];
}
