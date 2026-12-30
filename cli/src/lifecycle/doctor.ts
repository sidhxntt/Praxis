import { readFile } from "node:fs/promises";
import { createTheme } from "../ui/theme";
import path from "node:path";
import {
  PlannedContribution,
  PlannedFile,
  planProject,
  ProjectPlan,
  scopePrefix,
} from "../composer/compose";
import { adoptable } from "../adopt/registry";
import { praxisVersion, toConfigRecord } from "../config/record";
import { resolveModuleIds, resolveModules } from "../config/resolver";
import { CURRENT_SCHEMA_VERSION, PraxisConfig } from "../config/schema";
import { installCommand } from "../generator/generate";
import { readProjectFile, swapIntoProject } from "./add";
import { ChangelogEntry, ChangelogRepair, loadModuleChangelog, ModuleChangelog } from "./changelog";
import {
  classifyFile,
  FileState,
  Fingerprints,
  FINGERPRINTS_FILE,
  fingerprintsDigest,
  isProvenanceFile,
  readFingerprints,
  serializeFingerprints,
  sha256,
} from "./fingerprints";
import { matchesLock, MediaLock } from "../ui/media";
import { FrameworkRewrites, loadFrameworkRewrites } from "./framework";
import { addableModules, addModuleToConfig } from "./modules";
import {
  compareVersions,
  composeFoundation,
  CONFIG_FILE,
  defaultTemplatesRoot,
  findProjectRoot,
  notAProject,
  servedPlan,
  Foundation,
  loadProject,
  LoadedProject,
} from "./project";
import { agentFileCheck } from "./sync";
import { createPathMatcher, Tree, TreeFile } from "./tree";
import { COMPOSE_FILE, composeHas, composeNames, fitted, hasReformatted, limitSteps, wiredInOwnWords, wiringStep, working } from "./wiring";
import { recordedApiShape } from "../generator/foundation";
import { ARCHITECTURE_RECORD_FILE, ArchitectureInputError } from "../foundation";

export type Severity = "error" | "warning" | "info";

export interface DoctorFinding {
  severity: Severity;
  code:
    | "config-missing"
    | "config-invalid"
    | "module-missing"
    | "file-missing"
    | "anchor-missing"
    | "anchor-duplicated"
    | "wiring-missing"
    | "dependency-missing"
    | "script-missing"
    | "media-missing"
    | "media-changed"
    | "env-missing"
    | "module-undeclared"
    | "version-newer"
    | "version-older"
    | "version-unknown"
    | "known-defect"
    | "foundation-changed"
    | "files-edited"
    | "files-excluded"
    | "file-edited"
    | "upgrade-available"
    | "template-changed"
    | "fingerprints-missing"
    | "fingerprints-invalid"
    | "fingerprints-format"
    | "express-layout-1x"
    | "gin-layout-1x"
    | "layout-older"
    | "not-adopted"
    | "architecture"
    | "architecture-record-missing"
    | "architecture-record-invalid"
    | "agent-files-stale"
    | "agent-file-stale"
    | "agent-files-edited";
  message: string;
  module?: string;
  file?: string;
  /** Architecture findings: the 1-based line, or null when the finding is about the whole file. */
  line?: number | null;
  /** Architecture findings: the rule (env-outside-config, openapi-route-unserved, ...). */
  rule?: string;
  fix?: string;
  /** For foundation-changed, files-edited and upgrade-available: the individual items it stands for. */
  details?: DoctorFinding[];
}

/**
 * Checks that compare the project with today's foundation file by file. When
 * another Praxis version wrote the project, a difference may come from the
 * templates having changed between versions rather than from the project.
 * The recorded fingerprints tell the two apart; without them, these findings
 * are folded into one foundation-changed warning.
 */
const FOUNDATION_CODES: ReadonlySet<DoctorFinding["code"]> = new Set<DoctorFinding["code"]>([
  "file-missing",
  "anchor-missing",
  "wiring-missing",
  "dependency-missing",
  "script-missing",
  "env-missing",
  "module-undeclared",
]);

/** A change praxiflow doctor --fix makes, or would make. */
export interface DoctorFix {
  /**
   * The module changelog entry (F1, F2, ...); "template" for a file (and its
   * module's dependencies) today's templates write that the project never
   * had; or "fingerprints".
   */
  id: string;
  module?: string;
  file: string;
  action: "delete" | "patch" | "json-set" | "create" | "record";
  /** planned: doctor --fix would make it; applied: it did; skipped: it will not, see detail. */
  status: "planned" | "applied" | "skipped";
  /** What it does, or why it is skipped. */
  detail: string;
}

export interface DoctorReport {
  root: string;
  ok: boolean;
  runningVersion: string;
  writtenBy?: string;
  modules: string[];
  /**
   * valid: the project's fingerprints are trusted, so the per-file checks are
   * exact whatever version runs them. missing (projects from before
   * fingerprints) or invalid: doctor compares with today's templates.
   */
  fingerprints: "valid" | "missing" | "invalid";
  summary: { errors: number; warnings: number; infos: number };
  findings: DoctorFinding[];
  /** What --fix changes (planned or skipped), or changed (applied). */
  fixes: DoctorFix[];
  /** True when --fix wrote to the project. */
  fixed: boolean;
}

export interface DoctorOptions {
  cwd?: string;
  templatesRoot?: string;
  praxisVersion?: string;
  /** Fail on warnings as well as errors. */
  strict?: boolean;
  /** gitignore-style patterns for files the project removed on purpose. */
  ignore?: string[];
  changelog?: ModuleChangelog;
  /**
   * Apply the known fixes from the module changelog to files that are as
   * Praxis wrote them, and record fingerprints when the project has none.
   */
  fix?: boolean;
  /** With fix: also change files edited since Praxis wrote them. */
  force?: boolean;
  /**
   * --architecture: also check the code against praxis.architecture.json's
   * rules (spec 10.4); each finding has its file, line, rule and fix.
   */
  architecture?: boolean;
}

const ANCHOR = /(?:\/\/|#|<!--|\/\*|\{\/\*)\s*@praxis:([A-Za-z0-9_.-]+)/;

/**
 * Markers that share the @praxis: prefix but are not anchors: they annotate
 * the code below them, appear once per function, and nothing is wired in at
 * them (`// @praxis:auth user` on Convex, `// @praxis:public <reason>` on
 * Supabase). The architecture checks read them instead.
 */
const MARKERS: ReadonlySet<string> = new Set(["auth", "public"]);

/**
 * `praxiflow doctor`: checks a project against its praxis.config.json.
 *
 * The foundation for the recorded configuration is composed into a temporary
 * folder and compared with the project: every module file must still exist,
 * every @praxis: anchor must occur exactly once (so `praxiflow add` can wire
 * into it), each module's wiring and dependencies must still be there, and no
 * module may be wired in that the config does not list. The recorded
 * praxisVersion is compared with the running one, and the module changelog
 * flags defects Praxis has fixed since the project was written.
 *
 * With the fingerprints Praxis records at generation, each difference is
 * sorted exactly, whatever version runs doctor: the project's own edits,
 * template changes since (an upgrade is available), and real defects.
 *
 * With `fix`, the changelog's repairs are applied to files that are still as
 * Praxis wrote them, and fingerprints are recorded for a project that has
 * none; the report then describes the project after the fix.
 */
export async function runDoctor(options: DoctorOptions = {}): Promise<DoctorReport> {
  const first = await diagnose(options);
  if (!options.fix || first.writes.size === 0) return withArchitecture(first.report, options);
  await swapIntoProject(first.report.root, first.writes, "doctor");
  const after = await diagnose({ ...options, fix: false });
  return withArchitecture({
    ...after.report,
    fixed: true,
    fixes: first.report.fixes.map((item) => item.status === "planned" ? { ...item, status: "applied" } : item),
  }, options);
}

/** The findings of doctor --architecture for the project at root, in doctor's shape. */
export async function architectureFindings(root: string): Promise<DoctorFinding[]> {
  // Loaded on demand: plain doctor (and every other command) never reads the code.
  const { runArchitectureCheck } = await import("./architecture");
  const check = await runArchitectureCheck(root);
  if (check.status === "missing") {
    return [{
      severity: "info",
      code: "architecture-record-missing",
      file: ARCHITECTURE_RECORD_FILE,
      message: `The project has no ${ARCHITECTURE_RECORD_FILE} (Praxis writes it from 2.0 on), so there are no architecture rules to check.`,
      fix: "No action needed for a project Praxis 1.x generated.",
    }];
  }
  if (check.status === "invalid") {
    return [{
      severity: "error",
      code: "architecture-record-invalid",
      file: ARCHITECTURE_RECORD_FILE,
      line: null,
      rule: "architecture-record-invalid",
      message: check.reason ?? `${ARCHITECTURE_RECORD_FILE} cannot be read.`,
      fix: `Restore it from version control (git checkout -- ${ARCHITECTURE_RECORD_FILE}), or correct what the message names.`,
    }];
  }
  return check.findings.map((finding) => ({
    severity: finding.severity,
    code: "architecture" as const,
    file: finding.file,
    line: finding.line,
    rule: finding.rule,
    message: finding.message,
    fix: finding.fix,
  }));
}

async function withArchitecture(report: DoctorReport, options: DoctorOptions): Promise<DoctorReport> {
  if (!options.architecture || report.findings.some((finding) => finding.code === "config-missing")) return report;
  const findings = [...report.findings, ...(await architectureFindings(report.root))];
  const summary = {
    errors: findings.filter((item) => item.severity === "error").length,
    warnings: findings.filter((item) => item.severity === "warning").length,
    infos: findings.filter((item) => item.severity === "info").length,
  };
  return { ...report, findings, summary, ok: summary.errors === 0 && (!options.strict || summary.warnings === 0) };
}

interface Diagnosis {
  report: DoctorReport;
  /** Files --fix writes (undefined deletes), keyed by project path. */
  writes: Map<string, TreeFile | undefined>;
}

async function diagnose(options: DoctorOptions): Promise<Diagnosis> {
  const running = options.praxisVersion ?? praxisVersion();
  const start = path.resolve(options.cwd ?? process.cwd());
  const findings: DoctorFinding[] = [];
  const writes = new Map<string, TreeFile | undefined>();
  const fixes: DoctorFix[] = [];
  let fingerprintStatus: DoctorReport["fingerprints"] = "missing";
  const finish = (root: string, project?: LoadedProject, modules: string[] = []): Diagnosis => {
    const summary = {
      errors: findings.filter((item) => item.severity === "error").length,
      warnings: findings.filter((item) => item.severity === "warning").length,
      infos: findings.filter((item) => item.severity === "info").length,
    };
    return {
      writes,
      report: {
        root,
        ok: summary.errors === 0 && (!options.strict || summary.warnings === 0),
        runningVersion: running,
        writtenBy: project?.writtenBy,
        modules,
        fingerprints: fingerprintStatus,
        summary,
        findings,
        fixes,
        fixed: false,
      },
    };
  };

  const root = findProjectRoot(start);
  if (!root) {
    findings.push({
      severity: "error",
      code: "config-missing",
      ...notAProject(start),
    });
    return finish(start);
  }
  let project: LoadedProject;
  try {
    project = await loadProject(root, running);
  } catch (error) {
    findings.push({
      severity: "error",
      code: "config-invalid",
      file: CONFIG_FILE,
      message: error instanceof Error ? error.message : String(error),
    });
    return finish(root);
  }

  const prints = await readFingerprints(project.root, project.record);
  fingerprintStatus = prints.status;
  const fingerprints = prints.status === "valid" ? prints.fingerprints : undefined;
  checkVersion(project, running, fingerprints, findings);
  const expressLayout1x = await checkExpressLayout(project, findings) || await checkGinLayout(project, findings);
  // A 1.x Express or Gin layout is not restructured in place, so sync does not manage its agent files.
  const agentFiles = expressLayout1x ? new Set<string>() : await checkAgentFiles(project, findings);

  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const foundation = await composeFoundation(project.config, {
    templatesRoot,
    recordVersion: project.writtenBy ?? running,
    projectRoot: project.root,
  });
  try {
    const plan = servedPlan(await planProject(project.config, foundation.modules, { templatesRoot }), foundation);
    const rewrites = await loadFrameworkRewrites(project.config, templatesRoot, foundation.modules);
    // Left out for this run (--ignore), or for good (the exclude list in praxis.config.json).
    const skipped = createPathMatcher(options.ignore ?? []);
    const ignored = (file: string) => skipped(file) || project.excluded(file);
    const excluded = [...foundation.tree.keys()].filter((file) => !isProvenanceFile(file) && project.excluded(file));
    if (excluded.length > 0) {
      findings.push({
        severity: "info",
        code: "files-excluded",
        file: CONFIG_FILE,
        message: `The exclude list in ${CONFIG_FILE} covers ${excluded.length} foundation file${excluded.length === 1 ? "" : "s"}, which Praxis does not check or write: ${excluded.slice(0, 8).join(", ")}${excluded.length > 8 ? ` and ${excluded.length - 8} more` : ""}.`,
      });
    }
    const owners = fileOwners(plan);
    const origin = expressLayout1x ? "praxis" : await projectOrigin(project, foundation.modules, foundation.tree, owners, ignored, fingerprints);
    if (typeof origin === "object") {
      // Nothing to compare or repair: every other difference follows from this one.
      if (origin.finding.code === "not-adopted") {
        findings.splice(0, findings.length, origin.finding);
        return finish(project.root, project, foundation.modules);
      }
      findings.push(origin.finding);
    }
    const missing = new Set<string>();
    // With fingerprints, a file today's templates write that Praxis did not
    // write for this project is a template change, not a missing file.
    const recorded = (file: string) =>
      !fingerprints || Object.prototype.hasOwnProperty.call(fingerprints.files, file);

    // Module files, and the files Praxis itself writes (README, DESIGN.md).
    const byModule = new Map<string, string[]>();
    for (const file of foundation.tree.keys()) {
      if (isProvenanceFile(file) || ignored(file)) continue;
      if (await exists(project.root, file)) continue;
      // Files a framework deletes and writes again (next-env.d.ts, Next's own
      // frontend/AGENTS.md) come back on the next run.
      if (rewrites.mayBeAbsent(file)) continue;
      missing.add(file);
      if (!recorded(file)) continue;
      const owner = owners.get(file);
      if (owner) byModule.set(owner, [...(byModule.get(owner) ?? []), file]);
      else {
        findings.push({
          severity: "warning",
          code: "file-missing",
          file,
          message: `${file} is missing. Praxis writes it for every project of this kind.`,
        });
      }
    }
    for (const [module, files] of byModule) {
      const total = [...owners].filter(([file, owner]) => owner === module && recorded(file)).length;
      if (files.length === total) {
        findings.push({
          severity: "error",
          code: "module-missing",
          module,
          message: `${CONFIG_FILE} lists ${module}, but none of its files are in the project: ${files.join(", ")}.`,
          fix: `Restore them (praxiflow diff shows the foundation), or regenerate without ${module}.`,
        });
        continue;
      }
      for (const file of files) {
        findings.push({
          severity: "error",
          code: "file-missing",
          module,
          file,
          message: `${file} from ${module} is missing.`,
          fix: "Restore it (praxiflow diff shows its foundation content), or pass --ignore if it was removed on purpose.",
        });
      }
    }

    await checkAnchors(project.root, foundation.tree, missing, ignored, findings);
    // Django's OpenAPI document is rewritten whole by drf-spectacular (pdm run schema) whenever a
    // view changes, so the capabilities' patches to it do not stay verbatim; schema-check guards it.
    const regenerated = (file: string) => file === "openapi/openapi.yaml" && (project.record.backend as { stack?: unknown } | undefined)?.stack === "django";
    await checkWiring(project.root, plan, foundation.tree, missing, (file) => ignored(file) || rewrites.owns(file) || regenerated(file), findings);
    await checkPackages(project.root, plan, missing, ignored, findings);
    await checkEnvironment(project.root, plan, foundation.tree, ignored, findings);
    await checkMedia(project, plan, ignored, findings);
    await checkUndeclaredModules(project, plan, foundation.tree, templatesRoot, findings);
    if (fingerprints) {
      await sortByFingerprints(project, running, foundation.tree, fingerprints, rewrites, ignored, findings, agentFiles);
      if (fingerprints.legacyFormat) {
        findings.push({
          severity: "info",
          code: "fingerprints-format",
          file: FINGERPRINTS_FILE,
          message: `${FINGERPRINTS_FILE} stores bare SHA-256 digests (the format before 2.0). Secret scanners with their default rules, such as gitleaks's generic-api-key, report them as API keys next to paths such as src/http/middleware/auth.ts.`,
          fix: `praxiflow doctor --fix rewrites each digest as sha256:<hex> and records the new file's digest in ${CONFIG_FILE}; nothing else changes.`,
        });
      }
    } else {
      if (project.writtenBy !== running) groupVersionDifferences(project, running, findings);
      findings.push(
        prints.status === "invalid"
          ? {
            severity: "warning",
            code: "fingerprints-invalid",
            file: FINGERPRINTS_FILE,
            message: `${prints.reason}, so doctor cannot use it and compares the project with today's templates.`,
            fix: "praxiflow doctor --fix records the fingerprints again.",
          }
          : {
            severity: "info",
            code: "fingerprints-missing",
            file: FINGERPRINTS_FILE,
            message: `The project has no ${FINGERPRINTS_FILE} (Praxis records it from 1.4.5 on), so doctor compares it with today's templates and cannot tell your edits from template changes.`,
            fix: "praxiflow doctor --fix records the fingerprints, after which every check is exact.",
          },
      );
    }
    for (const step of await limitSteps(foundation.modules, (file) => readText(project.root, file))) {
      if (ignored(step.file)) continue;
      findings.push({ severity: "error", code: "wiring-missing", module: step.module, file: step.file, message: `${step.module} is not complete: one of its tests is of a limit this API does not have.`, fix: `${step.do}\n${step.code}` });
    }
    const defects = await checkChangelog(
      project,
      changelogModules(project, foundation.modules),
      options.changelog ?? loadModuleChangelog(),
      findings,
    );
    await planFixes(project, running, foundation, plan, prints.status, fingerprints, rewrites, ignored, defects, options.force === true, fixes, writes, expressLayout1x || origin !== "praxis");
    return finish(project.root, project, foundation.modules);
  } finally {
    await foundation.dispose();
  }
}

/**
 * Whether Praxis wrote the project. Valid fingerprints say so; without them
 * its files tell: every release left files that name Praxis, and files today's
 * templates still write byte for byte. With neither, or with a configuration
 * in today's form (every version that wrote schema version 4 recorded
 * fingerprints) beside a fraction of the server's files, the project was
 * never generated, whatever praxis.config.json says ("not-adopted", an
 * error). A 1.x server with (or with a record of) that few of today's files has an older layout
 * ("layout-older", a warning): its known defects are repaired, and today's
 * files are not added.
 */
async function projectOrigin(
  project: LoadedProject,
  modules: readonly string[],
  foundation: Tree,
  owners: ReadonlyMap<string, string>,
  ignored: (file: string) => boolean,
  fingerprints: Fingerprints | undefined,
): Promise<"praxis" | { finding: DoctorFinding }> {
  const core = modules.find((module) => /^(server|serverless)\./.test(module)) ?? modules.find((module) => module.startsWith("frontend."));
  let traced = fingerprints !== undefined;
  let present = 0;
  let total = 0;
  for (const [file, today] of foundation) {
    if (isProvenanceFile(file) || ignored(file)) continue;
    const ours = await readProjectFile(project.root, file);
    if (owners.get(file) === core) {
      total += 1;
      if (ours || (fingerprints && Object.prototype.hasOwnProperty.call(fingerprints.files, file))) present += 1;
    }
    if (ours && !traced) traced = ours.contents.equals(today.contents) || /praxi(s|flow)\b/i.test(ours.contents.toString("utf8"));
  }
  const few = core !== undefined && !core.startsWith("frontend.") && present * 2 < total;
  const count = `${present} of the ${total} files ${core} writes`;
  if (!traced || (few && !fingerprints && Number(project.record.schemaVersion) >= CURRENT_SCHEMA_VERSION)) {
    return {
      finding: {
        severity: "error",
        code: "not-adopted",
        file: CONFIG_FILE,
        message: `${CONFIG_FILE} describes a Praxis project, but Praxis did not write this one: it has ${count}, and no valid ${FINGERPRINTS_FILE}. There is nothing to check it against, and doctor --fix adds nothing to it.`,
        fix: `To bring an existing ${adoptable("or")} backend onto the Praxis architecture, remove ${CONFIG_FILE} and run praxiflow adopt --check. If the project is not to be a Praxis project, remove the file. If Praxis did generate it, restore the deleted files and ${FINGERPRINTS_FILE} from version control.`,
      },
    };
  }
  if (!few) return "praxis";
  return {
    finding: {
      severity: "warning",
      code: "layout-older",
      file: CONFIG_FILE,
      message: `This project has ${count}: it has the layout of an older Praxis version, which is not restructured in place. Known defects are still checked for the version that wrote it.`,
      fix: `Generate a project from the same configuration into a new folder (praxiflow --config ${CONFIG_FILE} --out ../${project.config.name}-2) and move your code across. doctor --fix applies the known fixes only; it adds none of today's files.`,
    },
  };
}

/**
 * The Praxis 1.x server layout a project still has, which 2.0 never
 * restructures in place (spec 14): "express" for src/lib/ (or the JavaScript
 * src/server.js) without src/platform, "gin" for internal/httpserver without
 * internal/platform, "django" for core/middleware.py (or core/idempotency.py) without core/platform. undefined for every other project. doctor and upgrade
 * share it.
 */
export async function legacyServerLayout(project: Pick<LoadedProject, "root" | "config">): Promise<"express" | "gin" | "django" | undefined> {
  const config = project.config;
  if (config.projectType === "pro-backend") {
    if (config.pro.stack === "python-django") {
      // 1.x Django kept core/{middleware,idempotency,locks,...}.py; 2.0 has core/platform and core/http.
      if (await exists(project.root, "core/platform/lifecycle.py")) return undefined;
      return await exists(project.root, "core/middleware.py") || await exists(project.root, "core/idempotency.py") ? "django" : undefined;
    }
    if (config.pro.stack !== "go-gin") return undefined;
    if (await exists(project.root, "internal/platform/lifecycle/lifecycle.go")) return undefined;
    return await exists(project.root, "internal/httpserver/router.go") ? "gin" : undefined;
  }
  if (!config.backend) return undefined;
  const backend = config.projectType === "fullstack" ? "backend/" : "";
  if (await exists(project.root, `${backend}src/platform/lifecycle.ts`)) return undefined;
  // 1.x Express kept its helpers in src/lib (env.ts, or up to 1.4.4 only shutdown.ts); its JavaScript variant had src/server.js.
  let lib = false;
  for (const helper of ["env.ts", "env.js", "shutdown.ts", "shutdown.js"]) lib ||= await exists(project.root, `${backend}src/lib/${helper}`);
  if (!lib && !(await exists(project.root, `${backend}src/server.js`))) return undefined;
  return "express";
}

/**
 * Praxis 2.0 composes Express as server.express (src/config, src/platform,
 * src/http, src/modules). A project Praxis 1.x wrote has src/lib/ instead and
 * is never restructured in place (spec 14), so the module files doctor
 * compares it with are the 2.0 ones; say so once, before those findings.
 */
async function checkExpressLayout(project: LoadedProject, findings: DoctorFinding[]): Promise<boolean> {
  const config = project.config;
  if ((await legacyServerLayout(project)) !== "express") return false;
  const backend = config.projectType === "fullstack" ? "backend/" : "";
  findings.push({
    severity: "warning",
    code: "express-layout-1x",
    file: `${backend}src/server.${await exists(project.root, `${backend}src/server.ts`) ? "ts" : "js"}`,
    message: "This Express backend has the Praxis 1.x layout (src/lib/). Praxis 2.0 generates Express with src/config, src/platform, src/http and src/modules, so the files below that it reports missing or different are the 2.0 layout's; 1.x projects are not restructured in place. Known defects are still checked for the version that wrote the project.",
    fix: `Keep using the Praxis version that wrote it (npx praxiflow@${project.writtenBy ?? "<that version>"} doctor), or generate a 2.0 project from the same configuration into a new folder (praxiflow --config ${CONFIG_FILE} --out ../${config.name}-2) and move your code across. doctor --fix applies the known fixes only; it adds no 2.0 files to this layout.`,
  });
  return true;
}

/**
 * Praxis 2.0 composes Gin as server.gin (internal/config, internal/platform,
 * internal/http, internal/modules). A project Praxis 1.x wrote has
 * internal/httpserver instead and, like a 1.x Express layout, is never
 * restructured in place: say so once, check its known defects, add no 2.0 files.
 */
async function checkGinLayout(project: LoadedProject, findings: DoctorFinding[]): Promise<boolean> {
  const config = project.config;
  if ((await legacyServerLayout(project)) !== "gin") return false;
  findings.push({
    severity: "warning",
    code: "gin-layout-1x",
    file: "internal/httpserver/router.go",
    message: "This Gin backend has the Praxis 1.x layout (internal/httpserver). Praxis 2.0 generates Gin with internal/config, internal/platform, internal/http and internal/modules, so the files below that it reports missing or different are the 2.0 layout's; 1.x projects are not restructured in place. Known defects are still checked for the version that wrote the project.",
    fix: `Keep using the Praxis version that wrote it (npx praxiflow@${project.writtenBy ?? "<that version>"} doctor), or generate a 2.0 project from the same configuration into a new folder (praxiflow --config ${CONFIG_FILE} --out ../${config.name}-2) and move your code across. doctor --fix applies the known fixes only; it adds no 2.0 files to this layout.`,
  });
  return true;
}

/**
 * Agent files (spec 10.5): AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder
 * notes, the enforcement config and the record's features must match what
 * praxiflow sync writes from praxis.architecture.json and the code. A stale
 * one is an error, so CI fails until sync runs; one edited by hand is a note,
 * because sync leaves it alone. Returns every file sync manages: written
 * from the record, they are never reported as template upgrades.
 */
async function checkAgentFiles(project: LoadedProject, findings: DoctorFinding[]): Promise<Set<string>> {
  let check;
  try {
    check = await agentFileCheck(project);
  } catch (error) {
    if (!(error instanceof ArchitectureInputError)) throw error;
    findings.push({
      severity: "error",
      code: "architecture-record-invalid",
      file: ARCHITECTURE_RECORD_FILE,
      message: error.message,
      fix: `Correct ${ARCHITECTURE_RECORD_FILE} (praxiflow diff shows how it differs from what Praxis wrote), then run praxiflow sync.`,
    });
    return new Set();
  }
  const { state, managed } = check;
  const plural = (count: number) => `${count} agent file${count === 1 ? "" : "s"}`;
  if (state.stale.length > 0) {
    findings.push({
      severity: "error",
      code: "agent-files-stale",
      message: `${plural(state.stale.length)} no longer match${state.stale.length === 1 ? "es" : ""} ${ARCHITECTURE_RECORD_FILE} and the code: ${state.stale.join(", ")}.`,
      fix: "Run praxiflow sync (praxiflow sync --dry-run lists what it writes; it never overwrites a file you edited).",
      details: state.stale.map((file) => ({
        severity: "error" as const,
        code: "agent-file-stale" as const,
        file,
        message: `${file} is not what praxiflow sync writes from ${ARCHITECTURE_RECORD_FILE} and the code.`,
        fix: "praxiflow sync",
      })),
    });
  }
  if (state.edited.length > 0) {
    findings.push({
      severity: "info",
      code: "agent-files-edited",
      message: `${plural(state.edited.length)} edited by hand differ${state.edited.length === 1 ? "s" : ""} from what praxiflow sync writes, so sync leaves ${state.edited.length === 1 ? "it" : "them"}: ${state.edited.join(", ")}.`,
      fix: "Keep the edits, or run praxiflow sync --force to write them from the record (praxiflow diff shows your changes first).",
    });
  }
  return new Set(managed);
}

function checkVersion(
  project: LoadedProject,
  running: string,
  fingerprints: Fingerprints | undefined,
  findings: DoctorFinding[],
): void {
  if (!project.writtenBy) {
    findings.push(fingerprints
      ? {
        severity: "info",
        code: "version-unknown",
        file: CONFIG_FILE,
        message: `${CONFIG_FILE} has no praxisVersion: it was written before Praxis recorded its version. Its fingerprints (recorded by Praxis ${fingerprints.praxisVersion}) keep the checks exact; known defects are checked for every older release.`,
      }
      : {
        severity: "warning",
        code: "version-unknown",
        file: CONFIG_FILE,
        message: `${CONFIG_FILE} has no praxisVersion: it was written before Praxis recorded its version, so known defects are checked for every older release.`,
        fix: "praxiflow doctor --fix applies the known fixes and records fingerprints, which make later checks exact.",
      });
    return;
  }
  const order = compareVersions(project.writtenBy, running);
  if (order > 0) {
    findings.push({
      severity: "warning",
      code: "version-newer",
      file: CONFIG_FILE,
      message: `The project was written by Praxis ${project.writtenBy}, newer than the ${running} you are running, so this check may be out of date.`,
      fix: `Run npx praxiflow@${project.writtenBy} doctor.`,
    });
  } else if (order < 0) {
    findings.push({
      severity: "info",
      code: "version-older",
      file: CONFIG_FILE,
      message: fingerprints
        ? `The project was written by Praxis ${project.writtenBy}; you are running ${running}. Its recorded fingerprints keep this check exact: your edits, template changes since ${project.writtenBy} and real problems are reported apart.`
        : `The project was written by Praxis ${project.writtenBy}; you are running ${running}, and the project has no fingerprints, so differences from today's templates cannot be told from your edits. For an exact check run npx praxiflow@${project.writtenBy} doctor.`,
    });
  }
}

/**
 * Without fingerprints, and with a project written by another (or an
 * unrecorded) Praxis version, the per-file comparisons are folded into one
 * warning: they cannot tell template changes between versions from changes to
 * the project. Version-independent findings (a module with none of its files,
 * a duplicated anchor, a known defect) stay as they are.
 */
function groupVersionDifferences(project: LoadedProject, running: string, findings: DoctorFinding[]): void {
  const details = findings.filter((finding) => FOUNDATION_CODES.has(finding.code));
  if (details.length === 0) return;
  for (const detail of details) findings.splice(findings.indexOf(detail), 1);
  const files = details.filter((detail) => detail.code === "file-missing").length;
  const exact = project.writtenBy
    ? `For an exact check run npx praxiflow@${project.writtenBy} doctor, or record fingerprints with praxiflow doctor --fix.`
    : "praxiflow doctor --fix records fingerprints, after which the check is exact.";
  const writer = project.writtenBy ? `Praxis ${project.writtenBy}` : "an unrecorded Praxis version";
  findings.push({
    severity: "warning",
    code: "foundation-changed",
    message:
      `The project was written by ${writer} and differs from the ${running} foundation in ${details.length} place${details.length === 1 ? "" : "s"}` +
      `${files ? `, including ${files} file${files === 1 ? "" : "s"} today's templates write that the project does not have` : ""}. ` +
      `These may be template changes between versions rather than drift; --json lists them. ${exact}`,
    fix: "praxiflow diff shows each difference.",
    details,
  });
}

/**
 * With fingerprints, each per-file finding is sorted by what happened to its
 * file: a file the project has not touched cannot have drifted, so a finding
 * on it is a template change (an upgrade is available); a file the project
 * changed while the templates did not gives an exact finding; a file both
 * changed (or one whose origin is unknown) is the only case left ambiguous.
 * The project's edits and the available upgrades are listed as notes.
 */
async function sortByFingerprints(
  project: LoadedProject,
  running: string,
  foundation: Tree,
  fingerprints: Fingerprints,
  rewrites: FrameworkRewrites,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
  /** Files sync writes from the record: their differences are reported as stale agent files, not as template changes. */
  agentFiles: ReadonlySet<string> = new Set(),
): Promise<void> {
  const states = new Map<string, FileState>();
  const paths = [...new Set([...Object.keys(fingerprints.files), ...foundation.keys()])].sort();
  for (const file of paths) {
    if (isProvenanceFile(file) || ignored(file)) continue;
    const ours = await readProjectFile(project.root, file);
    states.set(file, classifyFile(file, ours, foundation.get(file), fingerprints, rewrites));
  }
  const upgrades: DoctorFinding[] = [];
  const ambiguous: DoctorFinding[] = [];
  for (const finding of [...findings]) {
    if (!FOUNDATION_CODES.has(finding.code) || !finding.file) continue;
    const state = states.get(finding.file);
    if (!state) continue;
    if (state.unknown || (state.edited && state.drift)) ambiguous.push(finding);
    else if (!state.edited) upgrades.push(finding);
    else continue;
    findings.splice(findings.indexOf(finding), 1);
  }
  const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
  const list = (files: string[]) => files.length <= 8 ? files.join(", ") : `${files.slice(0, 8).join(", ")} and ${files.length - 8} more`;

  if (ambiguous.length > 0) {
    const exact = project.writtenBy && project.writtenBy !== running
      ? ` For an exact check of these, run npx praxiflow@${project.writtenBy} doctor.`
      : "";
    findings.push({
      severity: "warning",
      code: "foundation-changed",
      message:
        `${plural(ambiguous.length, "difference")} from the ${running} foundation are in files that both the project and the templates changed, or that predate the fingerprints, so doctor cannot tell whose change it is; --json lists them.${exact}`,
      fix: "praxiflow diff shows each difference.",
      details: ambiguous,
    });
  }

  const edited = [...states].filter(([, state]) => state.edited).map(([file]) => file);
  if (edited.length > 0) {
    findings.push({
      severity: "info",
      code: "files-edited",
      message: `${plural(edited.length, "file")} changed since Praxis wrote ${edited.length === 1 ? "it" : "them"} (your edits, additions and deletions): ${list(edited)}.`,
      fix: "praxiflow diff shows each change.",
      details: edited.map((file) => ({
        severity: "info" as const,
        code: "file-edited" as const,
        file,
        message: `${file} differs from what Praxis wrote.`,
      })),
    });
  }

  const drifted = [...states].filter(([file, state]) => state.drift && !agentFiles.has(file)).map(([file]) => file);
  if (drifted.length > 0) {
    const untouched = drifted.filter((file) => !states.get(file)!.edited).length;
    findings.push({
      severity: "info",
      code: "upgrade-available",
      message:
        `Praxis ${running} writes ${plural(drifted.length, "file")} differently from the version that wrote this project` +
        `${untouched ? ` (${untouched} of them unedited)` : ""}: ${list(drifted)}. These are template changes, not drift.` +
        `${upgrades.length ? ` ${plural(upgrades.length, "check")} that differ only because of them are listed in --json.` : ""}`,
      fix: "praxiflow diff lists each upgrade as a patch from the project's file to today's template.",
      details: [
        ...drifted.map((file) => ({
          severity: "info" as const,
          code: "template-changed" as const,
          file,
          message: `Praxis ${running} writes ${file} differently${states.get(file)!.edited ? "; the project also changed it" : ""}.`,
        })),
        ...upgrades,
      ],
    });
  }
}

/**
 * Plans what --fix does: the repair steps of every known defect the project
 * still has, applied only to files as Praxis wrote them (unless force), and
 * fingerprints for a project without valid ones. Nothing is written here.
 */
async function planFixes(
  project: LoadedProject,
  running: string,
  foundation: Foundation,
  plan: ProjectPlan,
  status: DoctorReport["fingerprints"],
  fingerprints: Fingerprints | undefined,
  rewrites: FrameworkRewrites,
  ignored: (file: string) => boolean,
  defects: Array<{ module: string; entry: ChangelogEntry }>,
  force: boolean,
  fixes: DoctorFix[],
  writes: Map<string, TreeFile | undefined>,
  /** A 1.x Express or Gin layout: today's server.express or server.gin files are not added to it. */
  expressLayout1x = false,
): Promise<void> {
  const files = fingerprints ? { ...fingerprints.files } : undefined;
  let fingerprintsChanged = false;
  const current = async (file: string): Promise<TreeFile | undefined> =>
    writes.has(file) ? writes.get(file) : readProjectFile(project.root, file);

  // A known fix is applied whole or not at all: half of one (prisma.config.ts
  // deleted while the schema still has no url) can leave a project worse off.
  for (const { module, entry } of defects) {
    const steps: Array<{ fix: DoctorFix; contents?: TreeFile; remove: boolean; unedited: boolean }> = [];
    let blocked = false;
    for (const step of entry.repair ?? []) {
      const prefix = scopePrefix(step.scope, project.config);
      if (prefix === undefined) continue;
      const file = prefix ? `${prefix}/${step.file}` : step.file;
      if (project.excluded(file)) continue;
      const ours = await current(file);
      const base = { id: entry.id, module, file, action: step.action };
      if (!ours) {
        if (step.action !== "delete") {
          steps.push({ fix: { ...base, status: "skipped", detail: `${file} is missing.` }, remove: false, unedited: false });
          blocked = true;
        }
        continue;
      }
      const recordedHash = files?.[file];
      const unedited = typeof recordedHash === "string"
        ? sha256(ours.contents) === recordedHash
        : (step.sha256 ?? []).includes(sha256(ours.contents));
      const edited = typeof recordedHash === "string"
        ? `${file} was edited since Praxis wrote it`
        : step.sha256?.length
          ? `${file} is not as the affected Praxis versions wrote it, so it may have been edited`
          : `${file} differs from project to project and this project has no fingerprints, so Praxis cannot tell whether it was edited`;
      const result = repair(step, ours, unedited || force);
      if (result.status === "done") continue;
      if (result.status === "skipped") {
        blocked = true;
        steps.push({
          fix: { ...base, status: "skipped", detail: result.reason === "edited" ? `${edited}; --force applies it anyway.` : result.reason },
          remove: false,
          unedited,
        });
        continue;
      }
      steps.push({
        fix: { ...base, status: "planned", detail: result.detail },
        contents: result.contents,
        remove: result.contents === undefined,
        unedited,
      });
    }
    if (blocked) {
      const reasons = steps.filter((item) => item.fix.status === "skipped").map((item) => item.fix.file);
      for (const item of steps) {
        fixes.push(item.fix.status === "skipped"
          ? item.fix
          : { ...item.fix, status: "skipped", detail: `${item.fix.detail} Not done: ${entry.id} is fixed whole or not at all, and ${reasons.join(", ")} cannot be changed.` });
      }
      continue;
    }
    for (const item of steps) {
      writes.set(item.fix.file, item.contents);
      fixes.push(item.fix);
      // A repaired file that was as Praxis wrote it is still Praxis's.
      if (files && item.unedited) {
        if (item.contents) files[item.fix.file] = sha256(item.contents.contents);
        else delete files[item.fix.file];
        fingerprintsChanged = true;
      }
    }
  }

  // Never on a 1.x Express or Gin layout: its foundation is the 2.0 layout, and adding
  // those files to a src/lib or internal/httpserver project would leave it half-restructured (spec 14).
  if (!expressLayout1x && await planNewTemplateFiles(project, running, foundation.tree, plan, files, rewrites, ignored, current, fixes, writes)) {
    fingerprintsChanged = true;
  }

  if (files && fingerprints?.legacyFormat) {
    fingerprintsChanged = true;
    fixes.push({
      id: "fingerprints-format",
      file: FINGERPRINTS_FILE,
      action: "record",
      status: "planned",
      detail: `Rewrite the ${Object.keys(files).length} digests in ${FINGERPRINTS_FILE} as sha256:<hex>, so default secret-scanner rules do not flag them, and record its new digest in ${CONFIG_FILE}.`,
    });
  }

  let next: Fingerprints | undefined;
  if (files && fingerprintsChanged) next = { praxisVersion: fingerprints!.praxisVersion, files };
  if (!files) {
    next = await baselineFingerprints(project, running, foundation.tree, rewrites, current);
    const unknown = Object.values(next.files).filter((value) => value === null).length;
    fixes.push({
      id: "fingerprints",
      file: FINGERPRINTS_FILE,
      action: "record",
      status: "planned",
      detail:
        `Record the SHA-256 of ${Object.keys(next.files).length} files in ${FINGERPRINTS_FILE} and its digest in ${CONFIG_FILE}` +
        (status === "invalid" ? ", replacing fingerprints that do not match the record" : "") +
        (unknown ? `; ${unknown} that differ from the ${running} foundation are recorded as of unknown origin, so Praxis never treats them as unedited` : "") +
        ".",
    });
  }
  if (!next) return;
  const text = serializeFingerprints(next);
  writes.set(FINGERPRINTS_FILE, { contents: Buffer.from(text), executable: false });
  const record = migratedRecord(project, running);
  record.fingerprints = fingerprintsDigest(text);
  writes.set(CONFIG_FILE, { contents: Buffer.from(`${JSON.stringify(record, null, 2)}\n`), executable: false });
}

/**
 * Files today's templates write that the project never had, because its
 * template is newer than the project (Express's openapi/openapi.yaml and
 * test/openapi.test.ts since #117): created as today's foundation has them,
 * never over an existing file, with the dependencies their module declares
 * and the project lacks added to package.json (an existing entry is never
 * changed). With fingerprints, such a file is one Praxis did not record for
 * the project; without them, any foundation file the project lacks when
 * another version wrote it (at the same version, a missing file was
 * deleted). Files removed on purpose are kept out with --ignore. Returns
 * whether the fingerprints changed.
 */
async function planNewTemplateFiles(
  project: LoadedProject,
  running: string,
  foundation: Tree,
  plan: ProjectPlan,
  files: Record<string, string | null> | undefined,
  rewrites: FrameworkRewrites,
  ignored: (file: string) => boolean,
  current: (file: string) => Promise<TreeFile | undefined>,
  fixes: DoctorFix[],
  writes: Map<string, TreeFile | undefined>,
): Promise<boolean> {
  let changed = false;
  const newer = (file: string) =>
    files ? !Object.prototype.hasOwnProperty.call(files, file) : project.writtenBy !== running;
  const owners = fileOwners(plan);
  const gaining = new Set<string>();
  for (const [file, today] of foundation) {
    if (isProvenanceFile(file) || ignored(file) || rewrites.mayBeAbsent(file) || !newer(file)) continue;
    if (await current(file)) continue;
    const module = owners.get(file);
    writes.set(file, today);
    fixes.push({
      id: "template",
      ...(module ? { module } : {}),
      file,
      action: "create",
      status: "planned",
      detail: `Create it as Praxis ${running} writes it; the project does not have it (pass --ignore if it was removed on purpose).`,
    });
    if (files) {
      files[file] = sha256(today.contents);
      changed = true;
    }
    if (module) gaining.add(module);
  }

  const additions = new Map<string, { module: string; names: string[] }>();
  for (const item of plan.contributions) {
    if (item.kind !== "package" || !gaining.has(item.module) || ignored(item.path)) continue;
    const ours = await current(item.path);
    if (!ours) continue;
    let packageJson: Record<string, Record<string, string> | unknown>;
    try {
      packageJson = JSON.parse(ours.contents.toString("utf8")) as Record<string, unknown>;
    } catch {
      continue;
    }
    const declared = new Set<string>();
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const value = packageJson[field];
      if (value && typeof value === "object") for (const name of Object.keys(value)) declared.add(name);
    }
    const names: string[] = [];
    for (const field of ["dependencies", "devDependencies"] as const) {
      const wanted = Object.entries(item.contribution[field] ?? {}).filter(([name]) => !declared.has(name));
      if (wanted.length === 0) continue;
      const existing = (packageJson[field] && typeof packageJson[field] === "object" ? packageJson[field] : {}) as Record<string, string>;
      const merged: Record<string, string> = { ...existing };
      for (const [name, version] of wanted) {
        merged[name] = version;
        names.push(`${name}@${version}`);
      }
      packageJson[field] = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    }
    if (names.length === 0) continue;
    const text = ours.contents.toString("utf8");
    const indent = /^[ \t]*\{\s*\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
    const result = { contents: Buffer.from(`${JSON.stringify(packageJson, null, indent)}\n`), executable: ours.executable };
    writes.set(item.path, result);
    const entry = additions.get(item.path) ?? { module: item.module, names: [] };
    entry.names.push(...names);
    additions.set(item.path, entry);
    const recorded = files?.[item.path];
    if (files && typeof recorded === "string" && sha256((await readProjectFile(project.root, item.path))?.contents ?? "") === recorded) {
      files[item.path] = sha256(result.contents);
      changed = true;
    }
  }
  const install = installCommand(project.config);
  for (const [file, { module, names }] of additions) {
    fixes.push({
      id: "template",
      module,
      file,
      action: "json-set",
      status: "planned",
      detail: `Add ${names.join(", ")}, which the new files need (no existing entry changes). Run ${[install.command, ...install.args].join(" ")} afterwards to update the lockfile.`,
    });
  }
  return changed;
}

type RepairResult =
  | { status: "change"; contents: TreeFile | undefined; detail: string }
  | { status: "done" }
  | { status: "skipped"; reason: string };

function repair(step: ChangelogRepair, ours: TreeFile, allowed: boolean): RepairResult {
  const text = ours.contents.toString("utf8");
  if (step.action === "delete") {
    if (!allowed) return { status: "skipped", reason: "edited" };
    return { status: "change", contents: undefined, detail: `Delete ${step.file}.` };
  }
  if (step.action === "patch") {
    const crlf = text.includes("\r\n");
    const body = crlf ? text.replace(/\r\n/g, "\n") : text;
    const count = occurrences(body, step.find!);
    if (count === 0) return { status: "skipped", reason: "The text this fix changes is not in the file; fix it by hand." };
    if (count > 1) return { status: "skipped", reason: "The text this fix changes appears more than once; fix it by hand." };
    if (!allowed) return { status: "skipped", reason: "edited" };
    let patched = body.replace(step.find!, () => step.replace!);
    if (crlf) patched = patched.replace(/\n/g, "\r\n");
    return {
      status: "change",
      contents: { contents: Buffer.from(patched), executable: ours.executable },
      detail: step.replace ? `Replace ${JSON.stringify(step.find)} with ${JSON.stringify(step.replace)}.` : `Remove ${JSON.stringify(step.find)}.`,
    };
  }
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return { status: "skipped", reason: "The file is not valid JSON; fix it by hand." };
  }
  const keys = step.key!;
  let parent: Record<string, unknown> = value;
  for (const key of keys.slice(0, -1)) {
    const child = parent[key];
    if (child === undefined) parent[key] = {};
    else if (!child || typeof child !== "object" || Array.isArray(child)) {
      return { status: "skipped", reason: `${keys.slice(0, keys.indexOf(key) + 1).join(".")} is not an object; fix it by hand.` };
    }
    parent = parent[key] as Record<string, unknown>;
  }
  const last = keys[keys.length - 1];
  const name = keys.join(".");
  if (JSON.stringify(parent[last]) === JSON.stringify(step.value)) return { status: "done" };
  // Adding a missing key overwrites nothing; changing a value the project set needs --force.
  if (parent[last] !== undefined && !allowed) {
    return { status: "skipped", reason: `${name} is ${JSON.stringify(parent[last])}, not ${JSON.stringify(step.value)}; --force replaces it.` };
  }
  parent[last] = step.value;
  const indent = /^[ \t]*\{\s*\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
  return {
    status: "change",
    contents: { contents: Buffer.from(`${JSON.stringify(value, null, indent)}\n`), executable: ours.executable },
    detail: `Set ${name} to ${JSON.stringify(step.value)}.`,
  };
}

/**
 * Fingerprints for a project that has none. With the version that wrote it,
 * generation is deterministic, so today's foundation is exactly what Praxis
 * wrote. With another or an unrecorded version, a file that matches today's
 * foundation gets its fingerprint; one that differs is recorded as of unknown
 * origin (null), because it may hold the project's edits, and Praxis never
 * treats it as unedited; a foundation file the project does not have is left
 * out, so it shows as a template change rather than a deletion.
 */
async function baselineFingerprints(
  project: LoadedProject,
  running: string,
  foundation: Tree,
  rewrites: FrameworkRewrites,
  current: (file: string) => Promise<TreeFile | undefined>,
): Promise<Fingerprints> {
  const files: Record<string, string | null> = {};
  const exact = project.writtenBy === running;
  for (const [file, today] of foundation) {
    if (isProvenanceFile(file)) continue;
    if (exact) {
      files[file] = sha256(today.contents);
      continue;
    }
    const ours = await current(file);
    if (!ours && !rewrites.mayBeAbsent(file)) continue;
    files[file] = rewrites.same(file, ours, today) ? sha256(today.contents) : null;
  }
  return { praxisVersion: running, files };
}

/**
 * praxis.config.json with the provenance this version writes. A record from
 * an older schema (no modules, run-time flags saved) is rewritten in today's
 * form with the same choices; praxisVersion stays what it was, or absent, so
 * known defects stay checked for the version that wrote the project.
 */
function migratedRecord(project: LoadedProject, running: string): Record<string, unknown> {
  const stored = project.record;
  if (stored.schemaVersion === CURRENT_SCHEMA_VERSION && Array.isArray(stored.modules)) return { ...stored };
  const record = toConfigRecord(project.config, project.writtenBy ?? running);
  if (!project.writtenBy) delete record.praxisVersion;
  return record;
}

/** File path to the module whose overlay writes it. */
function fileOwners(plan: ProjectPlan): Map<string, string> {
  const owners = new Map<string, string>();
  for (const item of plan.contributions) {
    if (item.kind === "file" && !owners.has(item.path)) owners.set(item.path, item.module);
  }
  return owners;
}

async function checkAnchors(
  root: string,
  foundation: Tree,
  missing: Set<string>,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
): Promise<void> {
  for (const [file, value] of foundation) {
    if (missing.has(file) || ignored(file) || file === CONFIG_FILE) continue;
    const text = value.contents.toString("utf8");
    if (!text.includes("@praxis:")) continue;
    const anchors = new Set<string>();
    for (const line of text.split(/\r?\n/)) {
      const match = ANCHOR.exec(line);
      if (match && !MARKERS.has(match[1])) anchors.add(match[0]);
    }
    if (anchors.size === 0) continue;
    const contents = await readText(root, file);
    if (contents === undefined) continue;
    for (const anchor of anchors) {
      const count = anchorOccurrences(contents, anchor);
      if (count === 0) {
        findings.push({
          severity: "error",
          code: "anchor-missing",
          file,
          message: `The anchor "${anchor}" is gone from ${file}. praxiflow add wires modules in at these anchors and will refuse modules that need it.`,
          fix: `Put the line "${anchor}" back where the foundation has it.`,
        });
      } else if (count > 1) {
        findings.push({
          severity: "error",
          code: "anchor-duplicated",
          file,
          message: `The anchor "${anchor}" appears ${count} times in ${file}. An anchor must be unique, or praxiflow add cannot tell where to wire in.`,
          fix: "Keep one copy of the anchor line.",
        });
      }
    }
  }
}

const placeOf = (item: Extract<PlannedContribution, { kind: "patch" }>) => ({ find: item.find, replacement: item.replacement });

async function checkWiring(
  root: string,
  plan: ProjectPlan,
  foundation: Tree,
  missing: Set<string>,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
): Promise<void> {
  const reported = new Set<string>();
  /** Documentation is one finding a file, whatever the number of modules. */
  const documented = new Map<string, string[]>();
  const names = await composeNames(root, foundation.get(COMPOSE_FILE)?.contents.toString("utf8"), (await recordedApiShape(root)).runtime);
  for (const item of plan.contributions) {
    if (item.kind !== "patch" || missing.has(item.path) || ignored(item.path)) continue;
    const { find } = item;
    const inserted = find && item.replacement.includes(find)
      ? item.replacement.replace(find, "")
      : item.replacement;
    const snippet = normalize(inserted);
    if (!snippet) continue;
    // A project that keeps a frontend of its own does without the image Praxis writes, so Compose has no service for it.
    if (item.path === COMPOSE_FILE && ignored("frontend/Dockerfile.frontend") && (item.definition.framework !== undefined || /^ {2}frontend:$/m.test(inserted))) continue;
    const base = foundation.get(item.path);
    // A later patch can split an earlier insertion; only check what the
    // foundation itself still contains verbatim.
    if (!base || !normalize(base.contents.toString("utf8")).includes(snippet)) continue;
    const contents = await readText(root, item.path);
    // The wiring may have gained lines since (the resource generator adds a
    // back-relation to a model a module wrote): its lines in order still count.
    if (contents === undefined || normalize(contents).includes(snippet) || linesInOrder(contents, inserted)) continue;
    // A comment someone reworded is not wiring.
    if (linesInOrder(working(item.path, contents), working(item.path, inserted))) continue;
    // Nor is its formatting: an adopted project has quotes and a line width of its own.
    if (hasReformatted(item.path, contents, inserted)) continue;
    // A project may name its services its own way, or write the place a module changes in its own words (wiring.ts).
    if (item.path === COMPOSE_FILE && names && composeHas(inserted, names)) continue;
    if (item.path.startsWith("ops/") && normalize(contents).includes(normalize(fitted(inserted, names)))) continue;
    const own = find.trim() !== "" && !find.includes("@praxis:") && !normalize(contents).includes(normalize(find));
    if (own && wiredInOwnWords(item.path, contents, placeOf(item), plan.contributions.flatMap((other) =>
      other.kind === "patch" && other !== item && other.module === item.module && other.path === item.path ? [placeOf(other)] : []))) continue;
    const key = `${item.module}:${item.path}${own && !/\.(md|txt)$/i.test(item.path) ? `:${find}` : ""}`;
    if (reported.has(key)) continue;
    reported.add(key);
    const documentation = /\.(md|txt)$/i.test(item.path);
    const earlier = documentation ? documented.get(item.path) : undefined;
    if (earlier) {
      earlier.push(item.module);
      continue;
    }
    if (own && !documentation) {
      const fit = (text: string) => (item.path === COMPOSE_FILE ? fitted(text, names) : text);
      const step = wiringStep({ module: item.module, capability: item.definition.capability, path: item.path, find: fit(find), replacement: fit(item.replacement) });
      findings.push({
        severity: "error",
        code: "wiring-missing",
        module: item.module,
        file: item.path,
        message: `${step.module} is not complete: ${item.path} does not have its change yet.`,
        fix: `${step.do}\n${step.code}`,
      });
      continue;
    }
    if (documentation) {
      documented.set(item.path, [item.module]);
      continue;
    }
    findings.push({
      severity: "error",
      code: "wiring-missing",
      module: item.module,
      file: item.path,
      message: `${item.path} no longer contains what ${item.module} wired into it, although ${CONFIG_FILE} still lists ${item.module}.`,
      fix: `Restore the ${item.module} wiring (praxiflow diff shows it), or regenerate without ${item.module} if the project no longer uses it.`,
    });
  }
  for (const [file, modules] of documented) {
    const list = modules.join(", ");
    findings.push({
      severity: "warning",
      code: "wiring-missing",
      module: modules[0],
      file,
      message: `${file} no longer contains what ${list} wired into it, although ${CONFIG_FILE} still lists ${modules.length === 1 ? modules[0] : "them"}.`,
      fix: `Describe ${modules.length === 1 ? "it" : "them"} there (praxiflow diff shows the text Praxis writes).`,
    });
  }
}

async function checkPackages(
  root: string,
  plan: ProjectPlan,
  missing: Set<string>,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
): Promise<void> {
  const cache = new Map<string, Record<string, unknown> | null>();
  for (const item of plan.contributions) {
    if (item.kind !== "package" || missing.has(item.path) || ignored(item.path)) continue;
    if (!cache.has(item.path)) {
      const text = await readText(root, item.path);
      try {
        cache.set(item.path, text === undefined ? null : JSON.parse(text) as Record<string, unknown>);
      } catch {
        cache.set(item.path, null);
        findings.push({
          severity: "error",
          code: "config-invalid",
          file: item.path,
          message: `${item.path} is not valid JSON.`,
        });
      }
    }
    const packageJson = cache.get(item.path);
    if (!packageJson) continue;
    const declared = new Set<string>();
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      const value = packageJson[field];
      if (value && typeof value === "object") for (const name of Object.keys(value)) declared.add(name);
    }
    const names = [
      ...Object.keys(item.contribution.dependencies ?? {}),
      ...Object.keys(item.contribution.devDependencies ?? {}),
    ];
    for (const name of names) {
      if (declared.has(name)) continue;
      findings.push({
        severity: "error",
        code: "dependency-missing",
        module: item.module,
        file: item.path,
        message: `${item.path} no longer declares ${name}, which ${item.module} needs.`,
        fix: `Add ${name} back, or regenerate without ${item.module}.`,
      });
    }
    const scripts = (packageJson.scripts ?? {}) as Record<string, unknown>;
    for (const [name, script] of Object.entries(item.contribution.scripts ?? {})) {
      if (name in scripts) continue;
      // It only runs a file the project does without.
      const runs = String(script).match(/\bscripts\/[\w./-]+/g) ?? [];
      if (runs.length && runs.every((file) => ignored(file))) continue;
      findings.push({
        severity: "warning",
        code: "script-missing",
        module: item.module,
        file: item.path,
        message: `${item.path} no longer has the "${name}" script from ${item.module}.`,
      });
    }
    for (const [name, prefix] of Object.entries(item.contribution.scriptPrefixes ?? {})) {
      const script = scripts[name];
      if (typeof script !== "string" || script.includes(prefix)) continue;
      findings.push({
        severity: "warning",
        code: "script-missing",
        module: item.module,
        file: item.path,
        message: `The "${name}" script in ${item.path} no longer runs "${prefix}" first, which ${item.module} added.`,
        fix: `Put "${prefix} && " back at the start of the script.`,
      });
    }
  }
}

/**
 * The landing-page template's film (media.lock.json). Its stills are committed
 * and checked like any generated file; the rest is downloaded and git-ignored,
 * so a missing one is only worth a note (a fresh clone, or no network yet),
 * while one that does not match the lock is a problem.
 */
async function checkMedia(
  project: LoadedProject,
  plan: ProjectPlan,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
): Promise<void> {
  const item = plan.contributions.find((entry) => entry.kind === "file" && path.posix.basename(entry.path) === "media.lock.json");
  if (!item || ignored(item.path)) return;
  let lock: MediaLock;
  try {
    lock = JSON.parse(await readText(project.root, item.path) ?? "") as MediaLock;
  } catch {
    return; // missing or edited: the file checks report it
  }
  const folder = path.posix.join(path.posix.dirname(item.path), "public", "templates-media", lock.template);
  const downloads = lock.files.filter((file) => !file.essential);
  const absent: string[] = [];
  for (const file of downloads) {
    const target = path.posix.join(folder, file.path);
    if (ignored(target)) continue;
    const bytes = await readFile(path.join(project.root, target)).catch(() => undefined);
    if (!bytes) absent.push(file.path);
    else if (!matchesLock(file, bytes)) {
      findings.push({
        severity: "warning",
        code: "media-changed",
        module: item.module,
        file: target,
        message: `${target} does not match ${item.path}, so the next dev or build downloads it again.`,
        fix: "To use your own picture, put it in another folder and set the component's media prop.",
      });
    }
  }
  if (absent.length > 0) {
    const directory = path.posix.dirname(item.path);
    findings.push({
      severity: "info",
      code: "media-missing",
      module: item.module,
      file: folder,
      message: `${absent.length} of the ${downloads.length} downloaded files of the landing page are not here, so it shows stills instead of its film.`,
      fix: `${directory === "." ? "" : `cd ${directory} && `}node scripts/fetch-media.mjs (dev and build also run it).`,
    });
  }
}

async function checkEnvironment(
  root: string,
  plan: ProjectPlan,
  foundation: Tree,
  ignored: (file: string) => boolean,
  findings: DoctorFinding[],
): Promise<void> {
  // The one file that reads the environment. Where a project took a setting out of it, nothing reads the variable any more.
  const config = [...foundation.keys()].find((file) => /^(?:backend\/)?src\/config\/index\.ts$/.test(file));
  const own = config && await readText(root, config);
  const unread = (name: string) => {
    if (!config || !own) return false;
    const reads = (text: string) => new RegExp(`\\b${name}\\b`).test(text);
    return reads(foundation.get(config)!.contents.toString("utf8")) && !reads(own);
  };
  for (const item of plan.contributions) {
    if (item.kind !== "env" || ignored(item.path)) continue;
    const text = await readText(root, item.path);
    // An adopted Django project keeps the names it had: a variable its typed configuration does not read is not missing, and one it does not use may be a comment.
    const reader = item.module === "server.django" ? await readText(root, path.posix.join(path.posix.dirname(item.path), "core/config.py")) : undefined;
    const assigned = reader === undefined ? /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/ : /^\s*(?:#\s*)?(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/;
    const names = new Set((text ?? "").split(/\r?\n/).map((line) => assigned.exec(line)?.[1]));
    for (const line of item.lines) {
      const name = line.slice(0, line.indexOf("="));
      if (names.has(name) || unread(name) || (reader !== undefined && !reader.includes(`"${name}"`))) continue;
      findings.push({
        severity: "warning",
        code: "env-missing",
        module: item.module,
        file: item.path,
        message: `${item.path} does not list ${name}, which ${item.module} reads. Teammates copying it will miss the variable.`,
      });
    }
  }
}

/** Modules whose files are all present although the config does not list them. */
async function checkUndeclaredModules(
  project: LoadedProject,
  plan: ProjectPlan,
  foundation: Tree,
  templatesRoot: string,
  findings: DoctorFinding[],
): Promise<void> {
  const selected = new Set(plan.modules);
  for (const module of addableModules(project.config)) {
    if (selected.has(module) || module.startsWith("ui.")) continue;
    let alternative: PraxisConfig;
    try {
      alternative = alternativeConfig(project.config, module);
    } catch {
      continue;
    }
    let modules: string[];
    let candidates: PlannedContribution[];
    try {
      modules = resolveModules(alternative);
      candidates = (await planProject(alternative, modules, { templatesRoot })).contributions;
    } catch {
      continue;
    }
    const distinctive = candidates.filter(
      (item): item is PlannedFile => item.kind === "file" && item.module === module && !foundation.has(item.path),
    );
    if (distinctive.length === 0) continue;
    const present = [];
    // What is on the exclude list is the project's own, whatever its name.
    for (const item of distinctive) if (!project.excluded(item.path) && await exists(project.root, item.path)) present.push(item.path);
    if (present.length !== distinctive.length) continue;
    findings.push({
      severity: "warning",
      code: "module-undeclared",
      module,
      message: `The project has every file ${module} writes (${present.join(", ")}), but ${CONFIG_FILE} does not list ${module}.`,
      fix: `If the project uses it, record it: praxiflow add ${module} wires anything missing and updates ${CONFIG_FILE}.`,
    });
  }
}

/** The project's config with `module` swapped in, replacing whatever holds its slot. */
function alternativeConfig(config: PraxisConfig, module: string): PraxisConfig {
  if (config.projectType !== "pro-backend" && config.backend) {
    const [kind, value] = module.split(".");
    if ((kind === "database" || kind === "auth" || kind === "cache") && config.backend[kind] !== "none") {
      const swapped = structuredClone(config);
      (swapped.backend as unknown as Record<string, string>)[kind] = value;
      return addModuleToConfig(swapped, module).config;
    }
  }
  return addModuleToConfig(config, module, { cloud: config.projectType === "pro-backend" ? config.pro.cloud ?? "aws" : undefined }).config;
}

/**
 * The modules whose known defects apply to a project: the template folders
 * today's Praxis composes for it, its 2.0 module IDs, and the modules the
 * version that wrote it used. A 1.x Express project keeps the database.*,
 * auth.* and cache.* modules it was written with even though 2.0 composes
 * server.express instead, so their defects (F1) are still found and fixed, and
 * a 1.x Gin project keeps pro.core and pro.gin.
 */
export function changelogModules(project: LoadedProject, composed: readonly string[]): string[] {
  const modules = new Set<string>(composed);
  for (const id of resolveModuleIds(project.config)) modules.add(id);
  const recorded = project.record.modules;
  if (Array.isArray(recorded)) for (const id of recorded) if (typeof id === "string") modules.add(id);
  // A 1.x Gin project was composed from pro.core and pro.gin, which 2.0 replaced with
  // server.gin; their defects are still found in a project a 1.x release wrote.
  if (project.config.projectType === "pro-backend" && project.config.pro.stack === "go-gin") {
    modules.add("pro.core");
    modules.add("pro.gin");
  }
  const backend = project.record.backend;
  if (typeof project.record.projectType === "string" && backend && typeof backend === "object") {
    // A 1.x Flow record (schema 1 to 3, with or without a module list).
    const fields = backend as Record<string, unknown>;
    if (typeof fields.framework === "string") modules.add(`backend.${fields.framework}`);
    for (const kind of ["database", "auth", "cache"]) {
      if (typeof fields[kind] === "string" && fields[kind] !== "none") modules.add(`${kind}.${fields[kind]}`);
    }
  }
  // Django was written by pro.core and pro.django before server.django (phase 3): a project from
  // those releases keeps their defects (the entries' affectedThrough limits them to 1.x versions).
  const pro = project.record.pro as { stack?: unknown } | undefined;
  const server = project.record.backend as { stack?: unknown } | undefined;
  if (pro?.stack === "python-django" || server?.stack === "django") {
    modules.add("pro.core");
    modules.add("pro.django");
  }
  return [...modules];
}

async function checkChangelog(
  project: LoadedProject,
  modules: string[],
  changelog: ModuleChangelog,
  findings: DoctorFinding[],
): Promise<Array<{ module: string; entry: ChangelogEntry }>> {
  const defects: Array<{ module: string; entry: ChangelogEntry }> = [];
  const seen = new Set<string>();
  for (const module of modules) {
    for (const entry of changelog.modules[module] ?? []) {
      if (seen.has(entry.id)) continue;
      if (project.writtenBy && compareVersions(project.writtenBy, entry.affectedThrough) > 0) continue;
      const version = project.writtenBy ? `Praxis ${project.writtenBy}` : "a Praxis release without a recorded version";
      const state = await detect(project, entry);
      seen.add(entry.id);
      // The version is in range, but the file no longer has the defect (fixed
      // by hand, or written from a source checkout that already had the fix).
      if (state === "absent") continue;
      findings.push({
        severity: "error",
        code: "known-defect",
        module,
        file: entry.detect?.[0]?.file,
        message: `${entry.id} (${entry.severity}) in ${module}, written by ${version}: ${entry.summary}`,
        fix: entry.repair?.length ? `${entry.fix} praxiflow doctor --fix does this where the files are as Praxis wrote them.` : entry.fix,
      });
      defects.push({ module, entry });
    }
  }
  return defects;
}

async function detect(project: LoadedProject, entry: ChangelogEntry): Promise<"present" | "absent" | "unknown"> {
  if (!entry.detect || entry.detect.length === 0) return "unknown";
  for (const detection of entry.detect) {
    const prefix = scopePrefix(detection.scope, project.config);
    if (prefix === undefined) return "absent";
    const file = prefix ? `${prefix}/${detection.file}` : detection.file;
    // A file the project keeps as its own is the project's to fix.
    if (project.excluded(file)) return "absent";
    const text = await readText(project.root, file);
    if (text === undefined || !new RegExp(detection.pattern).test(text)) return "absent";
  }
  return "present";
}

function normalize(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Every non-blank line of `snippet` appears in `contents`, in the same order (whitespace normalised). */
function linesInOrder(contents: string, snippet: string): boolean {
  const lines = (text: string) => text.split(/\r?\n/).map(normalize).filter(Boolean);
  const wanted = lines(snippet);
  const have = lines(contents);
  let at = 0;
  for (const line of wanted) {
    while (at < have.length && have[at] !== line) at += 1;
    if (at === have.length) return false;
    at += 1;
  }
  return wanted.length > 0;
}

function occurrences(contents: string, needle: string): number {
  let count = 0;
  for (let index = contents.indexOf(needle); index !== -1; index = contents.indexOf(needle, index + 1)) {
    count += 1;
  }
  return count;
}

/**
 * How often an anchor ("// @praxis:config") occurs as a whole name: a longer
 * anchor that starts with it ("// @praxis:config-shape") is another anchor.
 */
function anchorOccurrences(contents: string, anchor: string): number {
  const pattern = new RegExp(`${anchor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_.-])`, "g");
  return contents.match(pattern)?.length ?? 0;
}

async function exists(root: string, file: string): Promise<boolean> {
  return (await readText(root, file, false)) !== undefined;
}

async function readText(root: string, file: string, decode = true): Promise<string | undefined> {
  try {
    const contents = await readFile(path.join(root, ...file.split("/")));
    return decode ? contents.toString("utf8") : "";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw error;
  }
}

export interface DoctorFormatOptions {
  /** ANSI colour for the severity labels and the verdict; the words stay the same without it. */
  color?: boolean;
}

export function formatDoctorReport(report: DoctorReport, options: DoctorFormatOptions = {}): string {
  const theme = createTheme(options.color ?? false);
  const paint: Record<Severity, (text: string) => string> = { error: theme.fail, warning: theme.warn, info: theme.dim };
  // Outside a project there is no report to give, only where to run it.
  if (report.findings.length === 1 && report.findings[0].code === "config-missing") {
    return `praxiflow doctor: ${report.findings[0].message}\n${report.findings[0].fix}`;
  }
  const lines: string[] = [`praxiflow doctor: ${report.root}`];
  if (report.modules.length > 0) lines.push(`Modules: ${report.modules.join(", ")}`);
  const exact = report.fingerprints === "valid"
    ? "exact, from the recorded fingerprints"
    : "against today's templates (no valid fingerprints)";
  lines.push(
    `Written by Praxis ${report.writtenBy ?? "(unrecorded)"}; checked with ${report.runningVersion}, ${exact}.`,
    "",
  );
  if (report.fixed) {
    const applied = report.fixes.filter((item) => item.status === "applied");
    lines.push(`Fixed (${applied.length} change${applied.length === 1 ? "" : "s"}):`);
    for (const item of applied) lines.push(`  ${describeFix(item)}`);
    for (const item of report.fixes.filter((fix) => fix.status === "skipped")) lines.push(`  skipped ${describeFix(item)}`);
    lines.push("", "The project now:", "");
  }
  const label: Record<Severity, string> = { error: "ERROR", warning: "WARN ", info: "INFO " };
  for (const severity of ["error", "warning", "info"] as const) {
    for (const finding of report.findings.filter((item) => item.severity === severity)) {
      // Architecture findings lead with their rule and location, like a linter's.
      const where = finding.code === "architecture" && finding.file
        ? `${finding.file}${finding.line ? `:${finding.line}` : ""} `
        : "";
      lines.push(`${paint[severity](label[severity])} ${theme.dim(`[${finding.rule ?? finding.code}]`)} ${where ? theme.bold(where.trimEnd()) + " " : ""}${finding.message}`);
      if (finding.fix) lines.push(`       ${theme.command("fix:")} ${finding.fix}`);
    }
  }
  if (report.findings.length > 0) lines.push("");
  if (!report.fixed && report.fixes.length > 0) {
    const planned = report.fixes.filter((item) => item.status === "planned");
    if (planned.length > 0) {
      lines.push("praxiflow doctor --fix would:");
      for (const item of planned) lines.push(`  ${describeFix(item)}`);
    }
    const skipped = report.fixes.filter((item) => item.status === "skipped");
    if (skipped.length > 0) {
      lines.push(planned.length > 0 ? "and would leave:" : "praxiflow doctor --fix would leave:");
      for (const item of skipped) lines.push(`  ${describeFix(item)}`);
    }
    lines.push("");
  }
  const { errors, warnings, infos } = report.summary;
  lines.push(
    `${report.ok ? theme.ok("OK") : theme.fail("FAILED")}: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}, ${infos} note${infos === 1 ? "" : "s"}.`,
  );
  return lines.join("\n");
}

function describeFix(item: DoctorFix): string {
  const source = item.id === "fingerprints" ? "" : ` (${item.id}${item.module ? `, ${item.module}` : ""})`;
  return `${item.file}${source}: ${item.detail}`;
}
