import path from "node:path";
import { createTheme } from "../ui/theme";
import { praxisVersion } from "../config/record";
import { asConfigV4 } from "../config/resolver";
import { STACK_DESCRIPTORS } from "../foundation";
import { DoctorFinding, runDoctor } from "./doctor";
import { displayModuleId, modulesAddableTo } from "./modules";
import { compareVersions, findProjectRoot, loadProject, ProjectNotFoundError } from "./project";
import { agentFileState, AgentFileState, hasArchitectureRecord, readArchitectureRecord } from "./sync";

/**
 * The status view (spec 11.1): what `praxiflow` alone prints inside a
 * project, and `praxiflow status`. One screen: the architecture, drift
 * (doctor), stale agent files, what can be added, an available upgrade and
 * the one command to run next. It reads only.
 */

export const STATUS_OUTPUT_VERSION = 1;

/** doctor findings the agent-file section reports itself. */
const AGENT_FILE_CODES: ReadonlySet<string> = new Set(["agent-files-stale", "agent-files-edited"]);

export interface StatusProblem {
  severity: "error" | "warning";
  code: string;
  message: string;
  file?: string;
  fix?: string;
}

export interface StatusReport {
  /** True when doctor found no error and no agent file is stale. */
  ok: boolean;
  schemaVersion: typeof STATUS_OUTPUT_VERSION;
  project: {
    root: string;
    name: string;
    /** The Praxis version that wrote the project, or null when the record does not say. */
    writtenBy: string | null;
    runningVersion: string;
  };
  architecture: {
    /** "server", "serverless", or null for a frontend-only project. */
    kind: "server" | "serverless" | null;
    /** express, django, gin, convex, supabase, or null. */
    backend: string | null;
    /** Display name, such as "TypeScript + Express". */
    name: string;
    /** Folder of the backend ("" for the root) or null. */
    root: string | null;
    frontend: string | null;
    /** True when the project has praxis.architecture.json (the rest below comes from it). */
    record: boolean;
    layers: string[];
    features: string[];
    capabilities: string[];
  };
  doctor: {
    ok: boolean;
    errors: number;
    warnings: number;
    /** Errors and warnings, without the agent-file ones (agentFiles has those). */
    problems: StatusProblem[];
    /** How many changes doctor --fix would make. */
    fixes: number;
  };
  agentFiles: AgentFileState;
  addable: {
    /** Module ids praxiflow add accepts for this project. */
    modules: string[];
    /** Capability ids among them. */
    capabilities: string[];
    /** Generator commands the record lists (feature code), when the project has a record. */
    generators: string[];
  };
  upgrade: {
    /** True when the running Praxis is newer than the one that wrote the project. */
    available: boolean;
    from: string | null;
    to: string;
    /** What to run about it, or null. */
    command: string | null;
    message: string;
  };
  next: { command: string; reason: string };
}

export interface StatusOptions {
  cwd?: string;
  praxisVersion?: string;
  templatesRoot?: string;
}

const CAPABILITY_PREFIXES = ["pro.capability.", "capability."];

export async function runStatus(options: StatusOptions = {}): Promise<StatusReport> {
  const running = options.praxisVersion ?? praxisVersion();
  const start = path.resolve(options.cwd ?? process.cwd());
  if (!findProjectRoot(start)) throw new ProjectNotFoundError(start);
  const project = await loadProject(start, running);
  const v4 = asConfigV4(project.config);

  const hasRecord = await hasArchitectureRecord(project.root);
  const record = hasRecord ? (await readArchitectureRecord(project.root)).record : undefined;
  const backend = v4.backend;
  const backendId = backend ? (backend.architecture === "server" ? backend.stack : backend.platform) : null;
  const architecture: StatusReport["architecture"] = {
    kind: backend?.architecture ?? null,
    backend: backendId,
    name: backendId ? STACK_DESCRIPTORS[backendId].name : "Frontend only",
    root: backend ? (record ? record.root : v4.shape === "fullstack" ? "backend" : "") : null,
    frontend: v4.frontend ? `${v4.frontend.framework} (${v4.frontend.language})` : null,
    record: hasRecord,
    layers: record ? record.layers.map((layer) => layer.id) : [],
    features: record ? [...record.features] : [],
    capabilities: record ? [...record.capabilities] : backend ? [...backend.capabilities.resolved] : [],
  };

  const doctor = await runDoctor({ cwd: project.root, praxisVersion: running, templatesRoot: options.templatesRoot });
  const problems: StatusProblem[] = doctor.findings
    .filter((finding): finding is DoctorFinding & { severity: "error" | "warning" } =>
      finding.severity !== "info" && !AGENT_FILE_CODES.has(finding.code))
    .map((finding) => ({
      severity: finding.severity,
      code: finding.code,
      message: finding.message,
      ...(finding.file ? { file: finding.file } : {}),
      ...(finding.fix ? { fix: finding.fix } : {}),
    }));
  const fixes = doctor.fixes.filter((fix) => fix.status === "planned").length;
  const agentFiles = await agentFileState(project);

  const modules = modulesAddableTo(project.config).map((module) => displayModuleId(module.id));
  const generators = record
    ? record.generators.map((id) => `praxiflow add ${STACK_DESCRIPTORS[record.architecture === "server" ? record.stack : record.platform].generators[id]?.usage ?? id}`)
    : [];

  const writtenBy = project.writtenBy ?? null;
  const order = writtenBy ? compareVersions(writtenBy, running) : -1;
  const upgrade: StatusReport["upgrade"] = order < 0
    ? {
      available: true,
      from: writtenBy,
      to: running,
      command: "praxiflow upgrade --dry-run",
      message: `Praxis ${running} is newer than ${writtenBy ?? "the unrecorded version"} that wrote the project; praxiflow upgrade --dry-run lists what it would apply.`,
    }
    : order > 0
      ? {
        available: false,
        from: writtenBy,
        to: running,
        command: `npx praxiflow@${writtenBy}`,
        message: `The project was written by Praxis ${writtenBy}, newer than the ${running} running here; use npx praxiflow@${writtenBy}.`,
      }
      : { available: false, from: writtenBy, to: running, command: null, message: `Up to date: written by Praxis ${running}, the version running.` };

  const errors = problems.filter((problem) => problem.severity === "error").length;
  const report: StatusReport = {
    ok: doctor.summary.errors === 0 && agentFiles.stale.length === 0,
    schemaVersion: STATUS_OUTPUT_VERSION,
    project: { root: project.root, name: project.config.name, writtenBy, runningVersion: running },
    architecture,
    doctor: {
      ok: errors === 0,
      errors,
      warnings: problems.length - errors,
      problems,
      fixes,
    },
    agentFiles,
    addable: {
      modules,
      capabilities: modules.filter((id) => CAPABILITY_PREFIXES.some((prefix) => id.startsWith(prefix))),
      generators,
    },
    upgrade,
    next: { command: "", reason: "" },
  };
  report.next = nextCommand(report);
  return report;
}

/** The one command to run next, most urgent first. */
function nextCommand(report: StatusReport): StatusReport["next"] {
  if (report.upgrade.command && !report.upgrade.available && report.upgrade.from) {
    return { command: report.upgrade.command, reason: "The project is newer than this Praxis; check it with the version that wrote it." };
  }
  if (report.doctor.errors > 0) {
    return report.doctor.fixes > 0
      ? { command: "praxiflow doctor --fix", reason: `doctor found ${plural(report.doctor.errors, "problem")} and knows ${plural(report.doctor.fixes, "fix", "fixes")}; run praxiflow doctor first to see them.` }
      : { command: "praxiflow doctor", reason: `doctor found ${plural(report.doctor.errors, "problem")}; it says how to fix each.` };
  }
  if (report.agentFiles.stale.length > 0) {
    return { command: "praxiflow sync", reason: `${plural(report.agentFiles.stale.length, "agent file")} no longer match${report.agentFiles.stale.length === 1 ? "es" : ""} praxis.architecture.json and the code.` };
  }
  if (report.upgrade.available) {
    return { command: "praxiflow upgrade --dry-run", reason: `Praxis ${report.upgrade.to} writes some files differently; upgrade applies the ones still as Praxis wrote them and lists the rest.` };
  }
  return { command: "praxiflow verify", reason: "Everything is in place; verify runs the checks CI runs." };
}

function plural(count: number, word: string, many = `${word}s`): string {
  return `${count} ${count === 1 ? word : many}`;
}

export interface StatusFormatOptions {
  /** ANSI colour for meaning only (ok, warning, error). */
  color: boolean;
  /** Shown instead of the absolute project root (for example, relative to the current folder). */
  location?: string;
}

const LABEL = 14;

/** The status view people read. Calm: colour only for meaning, no animation. */
export function formatStatus(report: StatusReport, options: StatusFormatOptions): string {
  const colors = createTheme(options.color);
  const good = (text: string) => colors.ok(text);
  const bad = (text: string) => colors.fail(text);
  const warn = (text: string) => colors.warn(text);
  const dim = (text: string) => colors.dim(text);
  const heading = (text: string) => colors.heading(text);
  const row = (label: string, value: string) => `  ${label.padEnd(LABEL)}${value}`;
  const list = (items: string[], empty: string, max = 6) =>
    items.length === 0 ? empty : items.length <= max ? items.join(", ") : `${items.slice(0, max).join(", ")} and ${items.length - max} more`;

  const { project, architecture: arch } = report;
  const lines: string[] = [];
  const versions = project.writtenBy && project.writtenBy !== project.runningVersion
    ? `written by Praxis ${project.writtenBy}, viewed with ${project.runningVersion}`
    : `Praxis ${project.runningVersion}`;
  lines.push(`${colors.bold(project.name)}  ${dim(`${options.location ?? project.root} · ${versions}`)}`);

  lines.push("", heading("Architecture"));
  lines.push(row("Backend", arch.backend
    ? `${arch.name} (${arch.kind})${arch.root ? `, in ${arch.root}/` : ""}`
    : "none"));
  if (arch.frontend) lines.push(row("Frontend", arch.frontend));
  if (arch.record) {
    lines.push(row("Layers", arch.layers.join(", ")));
    lines.push(row("Features", list(arch.features, "none yet", 8)));
  }
  lines.push(row("Capabilities", list(arch.capabilities, "none", 8)));
  if (!arch.record) lines.push(row("Record", dim("no praxis.architecture.json (agent files as generated)")));

  lines.push("", heading("Health"));
  const doctor = report.doctor;
  if (doctor.errors === 0 && doctor.warnings === 0) {
    lines.push(`  ${good("✓")} doctor: no drift`);
  } else {
    const summary = [doctor.errors ? plural(doctor.errors, "error") : "", doctor.warnings ? plural(doctor.warnings, "warning") : ""].filter(Boolean).join(", ");
    lines.push(`  ${doctor.errors ? bad("✗") : warn("!")} doctor: ${summary}`);
    for (const problem of doctor.problems.slice(0, 3)) {
      lines.push(`      ${problem.severity === "error" ? bad("-") : warn("-")} ${truncate(problem.message, 70)}`);
    }
    if (doctor.problems.length > 3) lines.push(`      ${dim(`and ${doctor.problems.length - 3} more (praxiflow doctor)`)}`);
  }
  const files = report.agentFiles;
  if (!files.available) {
    lines.push(`  ${dim("-")} agent files: not managed by sync in this project`);
  } else if (files.stale.length === 0) {
    lines.push(files.edited.length
      ? `  ${good("✓")} agent files: none stale ${dim(`(${plural(files.edited.length, "file")} edited by hand, which sync leaves alone)`)}`
      : `  ${good("✓")} agent files: up to date`);
  } else {
    lines.push(`  ${bad("✗")} agent files: ${files.stale.length} stale: ${list(files.stale, "", 4)}`);
  }
  lines.push(`  ${report.upgrade.available ? warn("!") : good("✓")} ${report.upgrade.available
    ? `upgrade: Praxis ${report.upgrade.to} is newer than ${report.upgrade.from ?? "the unrecorded version"} (praxiflow upgrade)`
    : report.upgrade.command ? `version: ${report.upgrade.message}` : `version: up to date (${report.upgrade.to})`}`);

  lines.push("", heading("Can be added"));
  const others = report.addable.modules.filter((id) => !report.addable.capabilities.includes(id));
  lines.push(...wrappedRow("Modules", list(others, "none left", 8)));
  if (report.addable.capabilities.length) lines.push(...wrappedRow("Capabilities", list(report.addable.capabilities, "none left", 8)));
  // The usage without its optional flags; praxiflow add <generator> --help has the rest.
  report.addable.generators.forEach((generator, index) => lines.push(row(index === 0 ? "Feature code" : "", generator.replace(/ \[.*\]$/, ""))));

  lines.push("", heading("Next"));
  lines.push(`  ${colors.command(report.next.command)}`);
  lines.push(`  ${dim(report.next.reason)}`);
  return lines.join("\n");
}

/** A label and a comma-separated value, wrapped to 80 columns under the value. */
function wrappedRow(label: string, value: string): string[] {
  const width = 80 - 2 - LABEL;
  const lines: string[] = [];
  let line = "";
  for (const word of value.split(" ")) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.map((text, index) => `  ${(index === 0 ? label : "").padEnd(LABEL)}${text}`);
}

function truncate(text: string, width: number): string {
  const line = text.split("\n")[0];
  return line.length <= width ? line : `${line.slice(0, width - 1)}…`;
}
