import { isUtf8 } from "node:buffer";
import { spawn } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  applyContributions,
  planProject,
  PlannedContribution,
} from "../composer/compose";
import { LEGACY_RECORD_KEYS } from "../config/legacy";
import { isLegacyConfig } from "../config/normalize";
import { configSchemaUrl, praxisVersion, toConfigRecord } from "../config/record";
import { PraxisConfig } from "../config/schema";
import {
  ARCHITECTURE_RECORD_FILE,
  changeDecisionFile,
  DECISION_FILE,
  DECISIONS_DIRECTORY,
  FIRST_DECISION_FILE,
  renderChangeDecisionRecord,
} from "../foundation";
import { findExecutable, TOOL_HINTS } from "../generator/environment";
import { generationDate, recordedDecisions } from "../generator/foundation";
import { installCommand, mediaCommands } from "../generator/generate";
import { withStagingCleanup } from "../generator/staging";
import {
  FINGERPRINTS_FILE,
  fingerprintsDigest,
  isProvenanceFile,
  readFingerprints,
  serializeFingerprints,
  sha256,
} from "./fingerprints";
import { loadFrameworkRewrites } from "./framework";
import { migrationsTaken } from "./goProject";
import { addModuleToConfig, displayModuleId } from "./modules";
import { recordedApiShape } from "../generator/foundation";
import { CONFIG_FILE, composeFoundation, defaultTemplatesRoot, loadProject, servedPlan } from "./project";
import { leaveOutUnfit } from "./terraform";
import { unifiedDiff } from "./textDiff";
import { COMPOSE_FILE, composeNames, composeProblem, fitted, fittedAddition, limitSteps, modelsTaken, ownSignIn, placed, SCHEMA_FILE, WiringStep, wiringStep, withJobEnvironment } from "./wiring";
import { installFolders, sameFile, TreeFile } from "./tree";

export interface AddOptions {
  /** Folder inside the project. Defaults to the current directory. */
  cwd?: string;
  templatesRoot?: string;
  /** Cloud for Terraform, when the module implies it. */
  cloud?: string;
  /** Report what would change without writing anything. */
  dryRun?: boolean;
  /** Run the project's install command afterwards. Defaults to true. */
  install?: boolean;
  runCommand?: (command: string, args: string[], cwd: string) => Promise<void>;
  findExecutable?: (name: string) => string | undefined;
  /** The running Praxis version. */
  praxisVersion?: string;
}

export type ChangeAction = "create" | "update" | "delete";

export interface FileChange {
  path: string;
  action: ChangeAction;
  /**
   * foundation: the file still matched the foundation, so it now matches the
   * new foundation exactly. anchors: the file was edited after generation, so
   * only the module's contributions were applied to it, at the @praxis:
   * anchors. record: praxis.config.json.
   */
  method: "foundation" | "anchors" | "record";
}

export interface AddResult {
  /**
   * incomplete: the module was added, and `steps` are left to do by hand. It
   * does not work until they are done; doctor and verify report it until then.
   */
  status: "added" | "incomplete" | "already-present" | "dry-run";
  root: string;
  module: string;
  /** Modules the project gains, including ones the added module implies. */
  addedModules: string[];
  changes: FileChange[];
  /** New entries in .env.example files, by file. */
  environment: Array<{ file: string; keys: string[] }>;
  notes: string[];
  /** Places the project has written in its own words, where a person or agent makes the module's change. With dry-run: what would be left. */
  steps: WiringStep[];
  /** The install command that ran, or that should be run. */
  install?: string;
}

/** The module could not be applied cleanly. Nothing in the project was changed. */
export class AddConflictError extends Error {
  readonly exitCode = 1;
  constructor(readonly module: string, readonly problems: string[]) {
    super(
      `Could not add ${module}; the project was not changed.\n${problems.map((problem) => `  - ${problem}`).join("\n")}`,
    );
    this.name = "AddConflictError";
  }
}

/** The module was added, but the install step afterwards failed. */
export class AddInstallError extends Error {
  readonly exitCode = 1;
  constructor(readonly result: AddResult, detail: string) {
    super(
      `${result.module} was added to ${result.root}, but "${result.install}" failed: ${detail}\n` +
        `The changes were kept. Finish with: cd ${result.root} && ${result.install}`,
    );
    this.name = "AddInstallError";
  }
}

/**
 * `praxiflow add <module>`: applies one module to an existing project as if it
 * had been chosen at create time.
 *
 * The project's config and the config with the module added are both composed
 * into temporary folders. Every file that differs between the two foundations
 * is then brought forward:
 *  - a file the project still has exactly as the old foundation wrote it takes
 *    the new foundation's content, so an untouched project ends up byte for byte
 *    what create would write today;
 *  - a file edited since generation gets only the new module's contributions,
 *    applied with the composer's rules: overlays never overwrite, patches need
 *    their @praxis: anchor exactly once, package and environment entries must
 *    not conflict. A patch to an ordinary line the project now has in its own
 *    words is placed where it can only belong, or returned as a step
 *    (wiring.ts);
 *  - a file edited since generation that the change would have to take
 *    something out of is a conflict.
 * Results are staged beside the project and swapped in file by file, with the
 * originals kept until every rename has succeeded; any failure restores them.
 * praxis.config.json is updated in the same swap.
 */
export async function addModule(requested: string, options: AddOptions = {}): Promise<AddResult> {
  const running = options.praxisVersion ?? praxisVersion();
  const project = await loadProject(options.cwd ?? process.cwd(), running);
  const change = addModuleToConfig(project.config, requested, { cloud: options.cloud });
  const notes = [...project.notes];
  const base: AddResult = {
    status: "already-present",
    root: project.root,
    module: change.module,
    addedModules: [],
    changes: [],
    environment: [],
    notes,
    steps: [],
  };
  if (change.alreadyPresent) {
    notes.push(change.alreadyPresent);
    return base;
  }

  const signIn = change.module.startsWith("auth.") && change.module !== "auth.social" && project.config.projectType !== "pro-backend" && project.config.backend?.auth === "none" ? ownSignIn(project.root) : undefined;
  if (signIn) {
    throw new AddConflictError(change.module, [
      `This project signs people in with its own code (${signIn}). ${displayModuleId(change.module)} brings accounts and tokens of its own, and neither would know the other's users.`,
      "Keep yours: a new module takes its middleware for the routes that need a signed-in user.",
      "To replace it instead, port Praxis's by hand: praxiflow feature jwt-auth --stack express --out <new folder> writes it as reference code.",
    ]);
  }

  const install = options.install ?? true;
  const next = change.config;
  const command = installCommand(next);
  const oneInstall = [command.command, ...command.args].join(" ");
  // Each folder of an adopted full-stack project may have a lockfile of its own.
  const installs = installFolders(project.root);
  const commandText = installs.map((folder) => (folder ? `(cd ${folder} && ${oneInstall})` : oneInstall)).join(" && ");
  if (install && !options.dryRun) {
    const lookup = options.findExecutable
      ?? (options.runCommand ? undefined : (name: string) => findExecutable(name));
    if (lookup && !lookup(command.command)) {
      throw new Error(
        `Nothing was changed because ${command.command} is missing from PATH (${TOOL_HINTS[command.command] ?? "install it"}). ` +
          "Install it, or pass --no-install and run the install yourself.",
      );
    }
  }
  if (project.writtenBy && project.writtenBy !== running) {
    notes.push(
      `This project was written by Praxis ${project.writtenBy}; ${change.module} comes from the ${running} templates you are running.`,
    );
  }

  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const recordVersion = project.writtenBy ?? running;
  const before = await composeFoundation(project.config, { templatesRoot, recordVersion, projectRoot: project.root });
  try {
    const after = await composeFoundation(next, { templatesRoot, recordVersion, projectRoot: project.root });
    try {
      const oldPlan = servedPlan(await planProject(project.config, before.modules, { templatesRoot }), before);
      const newPlan = servedPlan(await planProject(next, after.modules, { templatesRoot }), after);
      const oldRewrites = await loadFrameworkRewrites(project.config, templatesRoot, before.modules);
      const newRewrites = await loadFrameworkRewrites(next, templatesRoot, after.modules);
      const oldKeys = new Set(oldPlan.contributions.map((item) => item.key));
      const newKeys = new Set(newPlan.contributions.map((item) => item.key));
      const added = newPlan.contributions.filter((item) => !oldKeys.has(item.key));
      const removed = oldPlan.contributions.filter((item) => !newKeys.has(item.key));
      const addedModules = after.modules.filter((id) => !before.modules.includes(id));

      const paths = [...new Set([...before.tree.keys(), ...after.tree.keys()])]
        .filter((file) => !sameFile(before.tree.get(file), after.tree.get(file)))
        .sort();

      const results = new Map<string, TreeFile | undefined>();
      const changes: FileChange[] = [];
      const edited: string[] = [];
      const problems: string[] = [];
      const current = new Map<string, TreeFile | undefined>();
      /** Files that already match the new foundation, so their fingerprint follows it. */
      const alreadyCurrent: string[] = [];
      const names = await composeNames(project.root, before.tree.get(COMPOSE_FILE)?.contents.toString("utf8"), (await recordedApiShape(project.root)).runtime);
      const steps: WiringStep[] = [];
      const skipped: string[] = [];
      for (const file of paths) {
        const ours = await readProjectFile(project.root, file);
        current.set(file, ours);
        if (isProvenanceFile(file)) continue;
        if (project.excluded(file)) {
          // Its own version of the file (a CI workflow, say) may need the same change.
          const [old, target] = [before.tree.get(file), after.tree.get(file)];
          notes.push(`${file} is on the exclude list in ${CONFIG_FILE}, so what ${change.module} writes there was left out. If the project has a file of its own for this, give it the same change${old && target ? `:\n${unifiedDiff(old.contents.toString("utf8"), target.contents.toString("utf8"), { before: file, after: file })}` : "."}`);
          continue;
        }
        const target = after.tree.get(file);
        if (oldRewrites.same(file, ours, before.tree.get(file))) {
          // Untouched since generation, apart from what a framework such as
          // Next.js rewrote: take the new foundation and keep the framework's part.
          let result = newRewrites.carry(file, ours, target);
          // A file under ops/ names the API as docker-compose.yml does, which may be the project's own way.
          if (!ours && result && file.startsWith("ops/") && isUtf8(result.contents)) result = { ...result, contents: Buffer.from(fitted(result.contents.toString("utf8"), names)) };
          if (sameFile(ours, result)) {
            alreadyCurrent.push(file);
            continue;
          }
          results.set(file, result);
          changes.push({ path: file, action: actionFor(ours, result), method: "foundation" });
        } else if (!newRewrites.same(file, ours, target)) {
          edited.push(file);
        }
      }

      if (after.go?.tool) problems.push(...(await migrationsTaken(project.root, before.tree, after.tree)).map((text) => `${text}. ${displayModuleId(change.module)} cannot be added to this project as it is.`));

      // Without the project's names, what is written for Compose would hold Praxis's own address and port.
      const unread = names ? undefined : await composeProblem(project.root);
      if (unread && added.some((item) => item.path === COMPOSE_FILE || item.path.startsWith("ops/"))) {
        problems.push(`${COMPOSE_FILE} cannot be read: ${unread}. ${displayModuleId(change.module)} changes it, or writes files that name its services.`);
      }

      // Files edited after generation: apply only the new contributions.
      const work = await mkdtemp(path.join(os.tmpdir(), "praxis-add-"));
      try {
        const contributions: PlannedContribution[] = [];
        for (const file of edited) {
          const ours = current.get(file);
          const taking = removed.filter((item) => item.path === file);
          if (taking.length > 0 && !/\.md$/i.test(file)) {
            problems.push(
              `${file} was edited after generation, and adding ${change.module} has to take out what ${describeModules(taking)} wrote there. ` +
                "Undo your edits to that file, or wire the module by hand.",
            );
            continue;
          }
          const giving = added.filter((item) => item.path === file);
          if (giving.length === 0) {
            notes.push(
              `${file} was edited after generation, so it was left as it is. The new foundation renders it differently (for example a list of modules); update it by hand if it matters.`,
            );
            continue;
          }
          if (!ours && giving.some((item) => item.kind === "patch")) {
            problems.push(
              `${file} was deleted from the project, and ${describeModules(giving)} wires into it.`,
            );
            continue;
          }
          if (ours) {
            const destination = path.join(work, file);
            await mkdir(path.dirname(destination), { recursive: true });
            await writeFile(destination, ours.contents);
            // What earlier modules wrote there can need the new one's variables (the worker reads the object storage's).
            for (const item of file === COMPOSE_FILE ? newPlan.contributions : []) {
              const old = item.kind === "patch" && item.path === file ? oldPlan.contributions.find((other) => other.key === item.key) : undefined;
              if (item.kind !== "patch" || old?.kind !== "patch" || old.replacement === item.replacement) continue;
              const amended = withJobEnvironment(await readFile(destination, "utf8"), old.replacement, item.replacement, names);
              if (amended !== undefined) await writeFile(destination, amended);
              else steps.push({ file, module: displayModuleId(change.module), do: "Give the services that run this project's jobs the variables that are new here.", code: fitted(item.replacement, names).replace(/\n *# @praxis:.*/g, "") });
            }
            await chmod(destination, ours.executable ? 0o755 : 0o644);
          }
          const adapter = giving.find((item) => item.kind === "file");
          if (ours && adapter && file.startsWith("src/platform/") && !newRewrites.same(file, ours, after.tree.get(file))) {
            problems.push(ownAdapter(file, adapter.module, change.module));
            continue;
          }
          contributions.push(...giving);
          const taken = file === SCHEMA_FILE && ours ? modelsTaken(ours.contents.toString("utf8"), giving.flatMap((item) => (item.kind === "patch" ? [item.replacement] : [])).join("\n")) : [];
          if (taken.length > 0) problems.push(`${file} has the model ${taken.join(", ")} (or its table) already, which ${describeModules(giving)} brings too.`);
        }
        if (problems.length === 0 && contributions.length > 0) {
          try {
            const { skippedDocumentation, open } = await applyContributions(work, next, contributions, {
              fit: (file, text) => fitText(file, text, names, notes),
              place: placed,
              note: (text) => { if (!notes.includes(text)) notes.push(text); },
            });
            steps.push(...open.map(wiringStep));
            const order = contributions.filter((item) => item.kind === "patch" && item.path === "src/app.ts" && /^ {2}app\./m.test(item.replacement) && !open.some((other) => other.path === item.path && other.module === item.module));
            if (order.length > 0) {
              notes.push(`src/app.ts has this project's own lines too. ${[...new Set(order.map((item) => displayModuleId(item.module)))].join(", ")} went in beside the lines Praxis wrote there; Express runs them in order, so check that they come before any error handler or router of yours that should have them.`);
            }
            for (const file of new Set(skippedDocumentation.map((item) => item.path))) {
              skipped.push(file);
              const modules = describeModules(skippedDocumentation.filter((item) => item.path === file));
              notes.push(
                `${file} was rewritten after generation, so the section ${modules} adds to it was skipped. praxiflow diff shows the foundation's version if you want to copy it.`,
              );
            }
          } catch (error) {
            problems.push(error instanceof Error ? error.message : String(error));
          }
        }
        if (problems.length > 0) {
          if (project.writtenBy !== running) {
            problems.push(
              `The project was written by ${project.writtenBy ? `Praxis ${project.writtenBy}` : "an unrecorded Praxis version"}, so its files may predate what the ${running} modules wire into. ` +
                `npx praxiflow@${project.writtenBy ?? "<that version>"} add ${requested} uses that version's modules.`,
            );
          }
          throw new AddConflictError(change.module, problems);
        }
        for (const file of edited) {
          if (!contributions.some((item) => item.path === file)) continue;
          const result = await readProjectFile(work, file);
          const ours = current.get(file);
          if (sameFile(ours, result)) continue;
          results.set(file, result);
          changes.push({ path: file, action: actionFor(ours, result), method: "anchors" });
        }
      } finally {
        await rm(work, { recursive: true, force: true });
      }

      // The Terraform of an earlier Praxis may lack what a module's files refer to, and would then refuse them all.
      const unfit = await leaveOutUnfit(project.root, after.tree, results, added, displayModuleId(change.module), steps);
      if (unfit.length > 0) {
        const folder = unfit[0].startsWith("backend/") ? "backend/" : "";
        for (const file of unfit) changes.splice(changes.findIndex((item) => item.path === file), 1);
        notes.push(
          `This project's Terraform differs from what Praxis ${running} writes, so what does not fit it was left out: ${unfit.join(", ")}. ` +
            `If you have never applied it, take ${["infra/terraform/", "k8s/", "docs/disaster-recovery.md"].map((item) => folder + item).join(", ")} and ${folder}.checkov.yaml from a fresh copy instead of doing the steps for them: praxiflow --config ${CONFIG_FILE} --out <new folder>. ` +
            "If it is running, do the steps, and read terraform plan before you apply.",
        );
      }

      steps.push(...await limitSteps(addedModules, async (file) =>
        (results.get(file) ?? await readProjectFile(project.root, file))?.contents.toString("utf8")));

      // Decision records (spec 10.6): the foundations above compose the project's own
      // records, so 0001 keeps the architecture as generated; the change gets the next one.
      const decisionFile = await appendDecisionRecord(project.root, before.tree, after.tree, {
        module: change.module,
        command: `praxiflow add ${change.module}${options.cloud ? ` --cloud ${options.cloud}` : ""}`,
        praxisVersion: running,
        // As the record names them (2.0 IDs), not the template folders that serve them.
        modulesAdded: recordedModules(next, recordVersion).filter((id) => !recordedModules(project.config, recordVersion).includes(id)),
        environment: environmentAdditions(current, results),
      }, results);
      if (decisionFile) changes.push({ path: decisionFile, action: "create", method: "record" });

      // praxis.fingerprints.json: a file that takes the new foundation gets its
      // fingerprint; a file Praxis wrote that received the module's wiring at
      // its anchors gets the fingerprint of the result; an edited file keeps
      // differing from its fingerprint. A project without valid fingerprints
      // is left as it is (praxiflow doctor --fix records them).
      const prints = await readFingerprints(project.root, project.record);
      let fingerprintsText: string | undefined;
      if (prints.status === "valid") {
        const files = { ...prints.fingerprints.files };
        const follow = (file: string) => {
          const target = after.tree.get(file);
          if (target) files[file] = sha256(target.contents);
          else delete files[file];
        };
        for (const change of changes) {
          const result = results.get(change.path);
          if (!result) delete files[change.path];
          else if (change.method === "foundation") follow(change.path);
          else {
            const ours = current.get(change.path);
            const recorded = files[change.path];
            if (ours && typeof recorded === "string" && sha256(ours.contents) === recorded) files[change.path] = sha256(result.contents);
            else follow(change.path);
          }
        }
        for (const file of alreadyCurrent) follow(file);
        // An edited file with a change left differs from what Praxis now writes, and doctor says so.
        for (const file of [...steps.map((step) => step.file), ...skipped]) if (edited.includes(file)) follow(file);
        // Recorded, or doctor --fix would create what was left out as a file that is new in this version.
        for (const file of unfit) follow(file);
        // The new decision record is Praxis's until someone edits it.
        if (decisionFile) files[decisionFile] = sha256(results.get(decisionFile)!.contents);
        fingerprintsText = serializeFingerprints({ praxisVersion: prints.fingerprints.praxisVersion, files });
        results.set(FINGERPRINTS_FILE, { contents: Buffer.from(fingerprintsText), executable: false });
        changes.push({ path: FINGERPRINTS_FILE, action: "update", method: "record" });
      } else if (prints.status === "invalid") {
        notes.push(`${prints.reason}, so it was not updated. praxiflow doctor --fix records the fingerprints again.`);
      }

      // praxis.config.json: update only what the configuration change touches,
      // keeping any field this version of Praxis does not write.
      const record = updatedRecord(project.record, project.config, next, recordVersion, running);
      if (isLegacyConfig(project.record)) {
        notes.push(`${CONFIG_FILE} was written in schema version ${String(project.record.schemaVersion)}; it is now rewritten in schema version 4 with the same choices.`);
      }
      if (fingerprintsText) record.fingerprints = fingerprintsDigest(fingerprintsText);
      results.set(CONFIG_FILE, {
        contents: Buffer.from(`${JSON.stringify(record, null, 2)}\n`),
        executable: false,
      });
      changes.push({ path: CONFIG_FILE, action: "update", method: "record" });
      changes.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

      if (changes.some((item) => item.method === "anchors" && /\.[cm]?tsx?$/.test(item.path)) && await hasFormatScript(project.root)) {
        notes.push(`Files the project edited were wired into, and a line may have grown past the width its formatter keeps: ${command.command} run format.`);
      }

      const { folder } = await recordedApiShape(project.root);
      const hosting = changes.map((item) => item.path).filter((file) => file === "render.yaml" || file.startsWith(".railway/"));
      if (folder && hosting.length > 0) {
        notes.push(`This project is in ${folder}/ of its repository, so tell the host: set the service's root directory to ${folder}${hosting.includes("render.yaml") ? ` (rootDir: ${folder} in render.yaml) and the Blueprint path to ${folder}/render.yaml` : ""}.`);
      }

      const environment = environmentAdditions(current, results);
      const result: AddResult = {
        status: options.dryRun ? "dry-run" : steps.length > 0 ? "incomplete" : "added",
        root: project.root,
        module: change.module,
        addedModules,
        changes,
        environment,
        notes,
        steps,
        install: commandText,
      };
      if (options.dryRun) return result;

      await swapIntoProject(project.root, results);
      if (install) {
        const run = options.runCommand ?? runCommand;
        try {
          for (const folder of installs) await run(command.command, command.args, path.join(project.root, folder));
          // A landing-page template added to the project brings its film (ui.<id>).
          if (addedModules.some((id) => id.startsWith("ui."))) {
            for (const step of mediaCommands(next)) await run(step.command, step.args, path.join(project.root, step.cwd ?? "."));
          }
        } catch (error) {
          throw new AddInstallError(result, error instanceof Error ? error.message : String(error));
        }
      }
      return result;
    } finally {
      await after.dispose();
    }
  } finally {
    await before.dispose();
  }
}

/** What an adapter of src/platform is for, in a person's words. */
const ADAPTERS: Readonly<Record<string, string>> = {
  cache: "a cache", queue: "a job queue", scheduler: "a job scheduler", mailer: "mail sending", storage: "file storage", sentry: "error reporting", metrics: "metrics",
  oauth: "OAuth sign-in", search: "search", realtime: "live updates", events: "an event stream", flags: "feature flags", audit: "an audit trail", telemetry: "tracing",
};

/** A module brings an adapter the project has written itself. */
function ownAdapter(file: string, module: string, requested: string): string {
  const what = ADAPTERS[path.posix.basename(file).replace(/\.ts$/, "")] ?? "an adapter";
  const feature = displayModuleId(module).replace(/^capability\./, "").replace("auth.social", "social-auth");
  return `This project has ${what} of its own (${file}). ${displayModuleId(requested)} would run Praxis's beside it, two for one job. Keep yours: a new module uses it as the others do. ` +
    `For Praxis's as reference code, to port what you want of it: praxiflow feature ${feature} --stack express --out <new folder>.`;
}

async function hasFormatScript(root: string): Promise<boolean> {
  try {
    return "format" in (JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as { scripts: object }).scripts;
  } catch {
    return false;
  }
}

/** A module's Compose text with the project's own names, and without what the project has already. */
function fitText(file: string, text: string, names: Awaited<ReturnType<typeof composeNames>>, notes: string[]): string {
  if (file.startsWith("ops/")) return fitted(text, names);
  if (file !== COMPOSE_FILE) return text;
  const kept = (name: string) => {
    const note = `${COMPOSE_FILE} has ${name} already, so the project's own was kept.`;
    if (!notes.includes(note)) notes.push(note);
  };
  const anchor = text.search(/^ *# @praxis:/m);
  return anchor === -1 ? fitted(text, names) : fittedAddition(fitted(text.slice(0, anchor), names), names, kept) + text.slice(anchor);
}

/**
 * Writes the next decision record into `results` when the change touches the
 * architecture (praxis.architecture.json differs) and the project has decision
 * records (foundation.core). Returns its path.
 */
async function appendDecisionRecord(
  root: string,
  before: Map<string, TreeFile>,
  after: Map<string, TreeFile>,
  change: { module: string; command: string; praxisVersion: string; modulesAdded: string[]; environment: Array<{ file: string; keys: string[] }> },
  results: Map<string, TreeFile | undefined>,
): Promise<string | undefined> {
  if (!after.has(FIRST_DECISION_FILE)) return undefined;
  const capabilities = (tree: Map<string, TreeFile>): string[] => {
    try {
      const record = JSON.parse(tree.get(ARCHITECTURE_RECORD_FILE)?.contents.toString("utf8") ?? "{}") as { capabilities?: unknown };
      return Array.isArray(record.capabilities) ? record.capabilities.filter((item): item is string => typeof item === "string") : [];
    } catch {
      return [];
    }
  };
  const capabilitiesBefore = capabilities(before);
  const capabilitiesAfter = capabilities(after);
  // The architecture is what praxis.architecture.json records: a deployment target or a
  // landing page template leaves it as it is, and gets no record.
  const recordText = (tree: Map<string, TreeFile>) => tree.get(ARCHITECTURE_RECORD_FILE)?.contents.toString("utf8");
  if (recordText(before) === recordText(after)) return undefined;
  const numbers = Object.keys(await recordedDecisions(root))
    .map((file) => Number(DECISION_FILE.exec(file.slice(DECISIONS_DIRECTORY.length + 1))?.[1] ?? 0));
  const number = Math.max(1, ...numbers) + 1;
  const file = changeDecisionFile(number, change.module);
  const text = renderChangeDecisionRecord({
    ...change,
    number,
    date: generationDate(),
    capabilitiesBefore,
    capabilitiesAfter,
  });
  results.set(file, { contents: Buffer.from(text), executable: false });
  return file;
}

function recordedModules(config: PraxisConfig, version: string): string[] {
  const modules = toConfigRecord(config, version).modules;
  return Array.isArray(modules) ? modules.filter((item): item is string => typeof item === "string") : [];
}

function describeModules(items: PlannedContribution[]): string {
  return [...new Set(items.map((item) => item.module))].join(", ");
}

function actionFor(before: TreeFile | undefined, after: TreeFile | undefined): ChangeAction {
  if (!before) return "create";
  if (!after) return "delete";
  return "update";
}

export async function readProjectFile(root: string, file: string): Promise<TreeFile | undefined> {
  const absolute = path.join(root, ...file.split("/"));
  try {
    const contents = await readFile(absolute);
    return { contents, executable: ((await stat(absolute)).mode & 0o111) !== 0 };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * The record add writes: the stored one with only what the configuration
 * change touches updated, keeping any field this version of Praxis does not
 * write. A 1.x record is first rewritten whole as schema version 4 (field by
 * field merging would leave a record that is half of each format); the
 * provenance policy still holds: praxisVersion stays what it was, or absent.
 */
function updatedRecord(
  stored: Record<string, unknown>,
  previous: PraxisConfig,
  next: PraxisConfig,
  version: string,
  running: string,
): Record<string, unknown> {
  const before = toConfigRecord(previous, version);
  const after = toConfigRecord(next, version);
  const record = isLegacyConfig(stored) ? legacyRecordAsV4(stored, before, running) : { ...stored };
  for (const [key, value] of Object.entries(after)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(value)) record[key] = value;
  }
  for (const key of Object.keys(before)) {
    if (!(key in after)) delete record[key];
  }
  return record;
}

/**
 * A 1.x record as the version 4 record `current` (toConfigRecord of the same
 * choices), keeping the stored praxisVersion (or its absence), the stored
 * fingerprints and any key neither format defines. "$schema" points at the
 * running version's schema, the first that describes version 4.
 */
function legacyRecordAsV4(
  stored: Record<string, unknown>,
  current: Record<string, unknown>,
  running: string,
): Record<string, unknown> {
  const record: Record<string, unknown> = { ...current, $schema: configSchemaUrl(running) };
  if (typeof stored.praxisVersion === "string") record.praxisVersion = stored.praxisVersion;
  else delete record.praxisVersion;
  const modules = record.modules;
  delete record.modules;
  for (const [key, value] of Object.entries(stored)) {
    if (key in current || LEGACY_RECORD_KEYS.includes(key)) continue;
    record[key] = value;
  }
  record.modules = modules;
  if (stored.fingerprints !== undefined) record.fingerprints = stored.fingerprints;
  return record;
}

function environmentAdditions(
  current: Map<string, TreeFile | undefined>,
  results: Map<string, TreeFile | undefined>,
): Array<{ file: string; keys: string[] }> {
  const additions: Array<{ file: string; keys: string[] }> = [];
  const names = (file: TreeFile | undefined) =>
    new Set(
      (file?.contents.toString("utf8") ?? "")
        .split(/\r?\n/)
        .map((line) => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line)?.[1])
        .filter((name): name is string => Boolean(name)),
    );
  for (const [file, result] of results) {
    if (!file.endsWith(".env.example")) continue;
    const before = names(current.get(file));
    const keys = [...names(result)].filter((name) => !before.has(name));
    if (keys.length > 0) additions.push({ file, keys });
  }
  return additions.sort((left, right) => (left.file < right.file ? -1 : 1));
}

/**
 * Moves staged results into the project. Every original is first moved into a
 * backup folder beside the project; if any step fails, everything moved so far
 * is put back. Signals are held off while files are being swapped.
 */
export async function swapIntoProject(
  root: string,
  results: Map<string, TreeFile | undefined>,
  label = "add",
): Promise<void> {
  const parent = path.dirname(root);
  const prefix = `.${path.basename(root)}.praxis-${label}-`;
  let staging = "";
  await withStagingCleanup(root, async () => {
    staging = await mkdtemp(path.join(parent, prefix));
    for (const [file, result] of results) {
      if (!result) continue;
      const destination = path.join(staging, "new", ...file.split("/"));
      await mkdir(path.dirname(destination), { recursive: true });
      await writeFile(destination, result.contents);
      await chmod(destination, result.executable ? 0o755 : 0o644);
    }
  });

  const journal: Array<{ file: string; backedUp: boolean; placed: boolean }> = [];
  const held: NodeJS.Signals[] = [];
  const hold = (signal: NodeJS.Signals) => held.push(signal);
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.on(signal, hold);
  try {
    for (const [file, result] of results) {
      const target = path.join(root, ...file.split("/"));
      const backup = path.join(staging, "old", ...file.split("/"));
      const entry = { file, backedUp: false, placed: false };
      journal.push(entry);
      try {
        await mkdir(path.dirname(backup), { recursive: true });
        await rename(target, backup);
        entry.backedUp = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      if (result) {
        await mkdir(path.dirname(target), { recursive: true });
        await rename(path.join(staging, "new", ...file.split("/")), target);
        entry.placed = true;
      }
    }
  } catch (error) {
    for (const entry of journal.reverse()) {
      const target = path.join(root, ...entry.file.split("/"));
      if (entry.placed) await rm(target, { force: true });
      if (entry.backedUp) await rename(path.join(staging, "old", ...entry.file.split("/")), target);
    }
    await rm(staging, { recursive: true, force: true });
    throw error;
  } finally {
    for (const signal of signals) process.off(signal, hold);
  }
  await rm(staging, { recursive: true, force: true });
  if (held.length > 0) process.kill(process.pid, held[0]);
}

export function runCommand(command: string, args: string[], cwd: string, stdoutToStderr = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: stdoutToStderr ? ["inherit", process.stderr, "inherit"] : "inherit" });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}`));
    });
  });
}
