import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { generateEndpoint } from "../../../generators/endpoint";
import { loadGeneratorProject } from "../../../generators/project";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import type { Finding } from "../../../verify/types";
import { compareFunctions } from "../../functions";
import type { LogicFunction, LogicReport } from "../../logic";
import { git } from "../../repository";
import type { RunResult, Sandbox } from "../../sandbox";
import { ProjectStep, runServer, ServerCommands, startFindings } from "../../server";
import { ChangedCommand, finding, StageJob, StageRun } from "../../stack";
import { coveredFindings } from "../../steps";
import type { GinPlan } from "./foundation";
import { asWritten, connectRoutes, readGoUnits, renamedFunctions } from "./logic";
import { toolCommand } from "./migrations";
import { compareSchema, readSchema, Schema, steady } from "./schema";
import { baselineAdded, changedSettings, readSettings } from "./settings";
import { GoProject, isGoCode, moduleOf, names } from "./source";
import type { GinState } from "./state";

/*
 * The checks of a Gin adoption: what is read before anything runs, the
 * commands that run it, the schema its migrations make, the comparison of its
 * functions, and the generators.
 */

/** Where every migration is once the code has moved: cmd/migrate builds them in from there. */
export const MIGRATIONS = "db/migrations";

const list = (output: string) => output.split("\0").filter(Boolean);
/** The Go code of a commit, or of now. */
function sources(root: string, commit?: string): Map<string, string> {
  const files = list(commit ? git(root, "ls-tree", "-r", "-z", "--name-only", commit).output : git(root, "ls-files", "-z").output).filter(isGoCode);
  return new Map(files.map((file) => [file, commit ? git(root, "show", `${commit}:./${file}`).output : existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : ""]));
}

const project = (root: string, module: string, commit?: string) => new GoProject(sources(root, commit), module);

/** The folders the API's command is built from: cmd/api once the code has moved, the old entry before. */
function built(code: GoProject, { app, stage }: Pick<GinState, "app" | "stage">): Set<string> {
  const old = app.entry ? path.posix.dirname(app.entry).replace(/^\.$/, "") : "cmd/api";
  return code.reach(stage !== "foundation" && code.package("cmd/api").length > 0 ? "cmd/api" : old);
}

/* -------------------------------------------------- before anything runs */

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^cmd\/|^internal\/(?!http\/security\.go)|^openapi\/|^db\/migrations\.go$|^\.go-arch-lint\.yml$/;

export async function inspectGin(root: string, state: GinState, plan: GinPlan): Promise<Finding[]> {
  if (state.stage === "behaviour") return [];
  const findings: Finding[] = [];
  const module = moduleOf(await readFile(path.join(root, "go.mod"), "utf8"));
  if (module !== state.module) findings.push(finding("module-changed", `go.mod names the module ${module}, and it was ${state.module}.`, `Put it back: module ${state.module}. The new files import it by that name.`, "go.mod"));
  const { entry } = state.app;
  if (state.stage === "foundation") {
    if (entry && !existsSync(path.join(root, entry))) return [...findings, finding("entry-changed", "The application's entry file is gone. It moves in stage 3, not before.", "Restore it, so this stage changes nothing the application runs.", entry)];
    return [...findings, ...settingFindings(root, state)];
  }
  findings.push(...coveredFindings(state.exclude, plan.tree.keys(), NEEDED));
  if (entry && !plan.tree.has(entry) && existsSync(path.join(root, entry))) findings.push(finding("entry-left", "The old entry file is still there. Two entry points drift apart.", "Move what it does to cmd/api/main.go and cmd/api/routes.go, delete it, and point app.build in praxis.adoption.json, the Dockerfile and the Makefile at ./cmd/api.", entry));
  if (!existsSync(path.join(root, "cmd/migrate/main.go"))) findings.push(finding("migrate-missing", "There is no cmd/migrate, which applies the migrations for Compose, for praxiflow verify and for a deployment.", "Copy cmd/migrate/main.go, db/migrations.go and internal/platform/database/migrate.go from the reference folder.", "cmd/migrate/main.go"));
  findings.push(...migrationFindings(root, state), ...startFindings(state), ...settingFindings(root, state));
  return findings;
}

/** Every old migration is in db/migrations, and nowhere else. */
function migrationFindings(root: string, state: GinState): Finding[] {
  const before = list(git(root, "ls-tree", "-r", "-z", "--name-only", state.startCommit, "--", `${state.migrationFolder}/`).output).filter((file) => file.endsWith(".sql")).map((file) => path.posix.basename(file));
  const now = list(git(root, "ls-files", "-z").output).filter((file) => file.endsWith(".sql"));
  const missing = before.filter((file) => !now.includes(`${MIGRATIONS}/${file}`));
  if (missing.length) return [finding("migrations-moved", `${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""} ${missing.length === 1 ? "is" : "are"} not in ${MIGRATIONS}, where cmd/migrate, praxiflow verify and praxiflow add read them.`, `Move the folder as it is: git mv ${state.migrationFolder}/* ${MIGRATIONS}/. Change no file in it, and give the code that embeds them db.Migrations().`, MIGRATIONS)];
  const twice = now.filter((file) => path.posix.dirname(file) !== MIGRATIONS && before.includes(path.posix.basename(file)));
  return twice.map((file) => finding("migrations-moved", `This migration is in ${MIGRATIONS} too. Two copies of a history drift apart.`, "Delete this one.", file));
}

const BASELINE: Readonly<Record<string, string>> = {
  Idempotency: "Praxis's Idempotency store, which sends a stored answer before a handler checks who asks",
  SecurityHeaders: "Praxis's security headers",
  CORS: "Praxis's CORS rules",
  RateLimits: "Praxis's rate limits",
  BodyLimit: "Praxis's body limit",
  RequestIDHeader: "the header X-Request-ID on every answer",
};

/** Timeouts, Gin's and the pool's own settings, and what came with the reference: no behaviour test sees most of them. */
function settingFindings(root: string, state: GinState): Finding[] {
  const code = project(root, state.module);
  const own = built(code, state);
  const findings: Finding[] = [];
  const added = state.stage === "foundation" ? [] : baselineAdded(code);
  if (added.length) findings.push(finding("baseline-added", `cmd/api turns on what this API did not have: ${added.map((name) => BASELINE[name]).join("; ")}. No behaviour test shows that.`, "Leave them out as the reference's cmd/api/main.go does: no Idempotency in httpx.Options, and every field of httpx.Without true. What the application had itself stays its own middleware. Each of them is a change of its own, after the adoption.", "cmd/api/main.go"));
  const variable = state.databaseVariable;
  if (state.stage !== "foundation" && !code.files.some((file) => own.has(file.folder) && names(file.source, variable))) findings.push(finding("database-variable", `The application read its database address from ${variable}, and nothing it is built from does now. The present hosting sets that one.`, `Read ${variable} in internal/config when DATABASE_URL is not set, as the reference's config.go does.`, "internal/config/config.go"));
  const changes = changedSettings(state.settings, readSettings(code, own));
  if (changes.length === 0) return findings;
  const [file] = [...sources(root)].find(([, text]) => /\bhttp\.Server\{/.test(text)) ?? [null];
  return [...findings, finding("settings-changed", `The HTTP server, Gin's engine or the database pool is not set up as it was:\n${changes.map((item) => `- ${item.setting}: ${item.before} before, ${item.now} now`).join("\n")}`, "Put them back: a long answer, a load balancer or a client's address may depend on them. A change the person wants is a change of its own, after the adoption. Where adopt read the old code wrongly, correct \"settings\" in praxis.adoption.json and tell the person.", file)];
}

/* ------------------------------------------------------------- running it */

const NOTHING = [process.execPath, "--eval", ""];

/** Builds, migrates and tests with the project's own commands and its own migration tool. */
export function ginCommands({ databases }: Pick<Sandbox, "databases">, state: GinState): ServerCommands {
  const { app, stage, migratesAtStart: atStart, migrationTool, migrationToolVersion } = state;
  const [old, moved] = [stage === "behaviour", stage === "move" || stage === "handover"];
  const folder = moved ? MIGRATIONS : state.migrationFolder;
  const never = "The migration history must apply to an empty database. Never edit a migration that was applied; add a new one.";
  const tool = (database: string, to?: string) => toolCommand({ ...migrationTool, folder, version: migrationToolVersion ?? undefined, to }, database);
  const step = (command: ProjectStep["command"], display: string, database: string, say = "Applying the migrations to an empty database"): ProjectStep => ({ say, rule: "migrate", display, command, database, fix: never });
  const own = "go run ./cmd/migrate";
  return {
    prepare: [
      { say: "Downloading the modules", rule: "install", display: "go mod download", command: "go mod download", database: databases.tests, fix: "Run go mod tidy and commit go.mod and go.sum." },
      ...(app.build ? [{ say: "Building", rule: "build", display: app.build, command: app.build, database: databases.tests, fix: old ? "The project must build before anything changes." : "Correct the file the message names. For a missing go.sum entry, run go mod tidy and commit both files." }] : []),
      ...(old ? [] : [{ say: "Compiling every package", rule: "build", display: "go build ./...", command: "go build ./...", database: databases.tests, fix: "Correct the file the message names. For a missing go.sum entry, run go mod tidy and commit both files." }]),
    ],
    migrate(database) {
      // The project's tests may expect a database that has its tables.
      if (database === databases.tests) return moved ? step(own, own, database) : step(tool(database), `${migrationTool.name} up`, database);
      if (!moved) {
        // Empty, so that the run shows the application makes its own tables as it starts.
        return atStart ? step(NOTHING, "nothing", database, "Leaving the database empty: the application applies its migrations as it starts") : step(tool(database), `${migrationTool.name} up`, database);
      }
      // What a live database has: the old history, applied by the old tool. The new command, or the application, goes on from there.
      const history = tool(database, state.lastMigration);
      return step(atStart ? history : shell(history, own.split(" ")), `${migrationTool.name} up to ${state.lastMigration}${atStart ? "" : `, then ${own}`}`, database, `Applying the old migrations with ${migrationTool.name}, as on a live database, then the new ones`);
    },
    tests: app.test ? { say: "Running the project's own tests", rule: "tests", display: app.test, command: app.test, database: databases.tests, fix: old ? "The project's tests must pass before anything changes. Correct them. For those that need a service or a program adopt does not start, set app.test in praxis.adoption.json to a command that leaves them out by name (go test -skip 'TestName' ./...), and list them under testsLeftOut." : "Correct the code; change a test only where it names a package or a function that moved." } : undefined,
    matching: (what) => (what === "trailing slash" ? ": engine.RedirectTrailingSlash in internal/http/server.go must be what it was; Gin's own default is true" : ": engine.RedirectFixedPath in internal/http/server.go must be what it was; Gin's own default is false"),
  };
}

/** Two commands one after the other, without a shell: both get arguments with characters a shell reads. */
const shell = (...commands: string[][]): string[] => [process.execPath, "--eval", `for (const [command, ...args] of ${JSON.stringify(commands)}) { const { status, error } = require("node:child_process").spawnSync(command, args, { stdio: "inherit" }); if (error) throw error; if (status) process.exit(status); }`];

/** go test ./... names every package, so the end of its output seldom has the test that failed. */
export function failedTests(result: RunResult): RunResult {
  if (result.code === 0 || !/^\s*--- FAIL: /m.test(result.output)) return result;
  const kept: string[] = [];
  let inside = false;
  for (const line of result.output.split("\n")) {
    if (/^\s*--- /.test(line)) inside = line.includes("--- FAIL: ");
    else if (!/^\s{4,}/.test(line)) inside = false;
    if (inside || /^(FAIL\s+\S|panic: )/.test(line)) kept.push(line);
  }
  return { ...result, output: kept.join("\n") };
}

/** praxis.adoption.answers.json of a Gin project: what the shared code records, and the schema. */
interface Recorded {
  answers: string;
  schema: Schema;
}
const serializeRecorded = ({ answers, schema }: Recorded): string => `${JSON.stringify({ ...(JSON.parse(answers) as object), schema }, null, 1)}\n`;
function parseRecorded(text: string): Recorded {
  const { schema, ...answers } = JSON.parse(text) as { schema: Schema };
  return { answers: JSON.stringify(answers), schema };
}

export async function runGin(sandbox: Sandbox, job: StageJob<GinState>): Promise<StageRun<GinState>> {
  const { databases } = sandbox;
  const old = job.recorded === undefined ? undefined : parseRecorded(job.recorded);
  const outcome = await runServer(sandbox, { ...job, recorded: old?.answers }, ginCommands(sandbox, job.state));
  const { recorded, ...rest } = outcome;
  if (outcome.findings.length) return rest;
  job.progress("Reading the schema the migrations made");
  const read = await readSchema(sandbox, databases.behaviour);
  if ("findings" in read) return { ...rest, findings: read.findings };
  if (!old) {
    const again = await readSchema(sandbox, databases.again);
    if ("findings" in again) return { ...rest, findings: again.findings };
    return { ...rest, recorded: { text: serializeRecorded({ answers: recorded!.text, schema: steady(read.schema, again.schema) }), state: recorded!.state } };
  }
  const findings = compareSchema(old.schema, read.schema);
  if (job.state.migratesAtStart && !Object.keys(read.schema).some((name) => name.startsWith("TABLE ") && name.endsWith("idempotency_keys"))) {
    findings.push(finding("migrates-at-start", "The application applied its migrations as it started, and does not any more: the last one is not in the database it ran on. The present hosting has no other step that would.", "Call database.Migrate(ctx, db.Pool(), migrations.Migrations(), log) in cmd/api/main.go where the old entry file did it.", "cmd/api/main.go"));
  }
  return { ...rest, findings };
}

/* ------------------------------------------------------ business logic */

export async function movedLogic(root: string, state: Pick<GinState, "startCommit" | "module">, foundation: Tree): Promise<LogicReport> {
  const [before, after] = [project(root, state.module, state.startCommit), project(root, state.module)];
  const praxis = new Set([...foundation].filter(([file]) => isGoCode(file)).flatMap(([, { contents }]) => [...contents.toString("utf8").matchAll(/^func (?:\([^)]*\) )?(\w+)/gm)].map((match) => match[1])));
  const renamed = renamedFunctions(before, after);
  const now = new Map(after.files.map((file) => [file.file, file.source]));
  const report = await compareFunctions(root, state.startCommit, foundation, {
    isCode: isGoCode,
    // A file of now that is not one of the old: there a function with a new name goes by its old one.
    read: (file, text) => readGoUnits(file, text, state.module, now.get(file) === text ? renamed : undefined),
    connect: (old, today) => connectRoutes(old, today, before, after, praxis, renamed),
  });
  const functions = report.functions.map((item) => ({ ...item, differences: item.differences.map((difference) => (difference.kind === "call" || difference.kind === "order" ? { ...difference, before: asWritten(difference.before), after: asWritten(difference.after) } : difference)) }));
  return { ...report, functions: [...functions, ...embedded(root, state.startCommit)] };
}

/** Files the program is built with, such as prompts and mail texts: what they say is business logic too. */
function embedded(root: string, startCommit: string): LogicFunction[] {
  /** Path to the hash of its contents. */
  const tree = (commit: string) => new Map(list(git(root, "ls-tree", "-r", "-z", commit).output).map((line) => /^\d+ \w+ (\w+)\t([^]*)$/.exec(line)!).map((match): [string, string] => [match[2], match[1]]));
  const old = tree(startCommit);
  const texts = sources(root, startCommit);
  const patterns = [...texts].flatMap(([file, text]) => [...text.matchAll(/^\/\/go:embed (.+)$/gm)].flatMap((match) => match[1].trim().split(/\s+/)).map((pattern) => path.posix.join(path.posix.dirname(file), pattern.replace(/^all:/, "").replace(/"/g, ""))));
  if (patterns.length === 0) return [];
  const covers = (file: string) => patterns.some((pattern) => file === pattern || file.startsWith(`${pattern}/`) || new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")}$`).test(file));
  const now = tree("HEAD");
  const [before, after] = [new Set(old.values()), new Set(now.values())];
  /** How many of the last parts of two paths are the same. */
  const alike = (left: string, right: string) => {
    const [a, b] = [left.split("/").reverse(), right.split("/").reverse()];
    const end = a.findIndex((part, index) => part !== b[index]);
    return end < 0 ? a.length : end;
  };
  return [...old].filter(([file, hash]) => covers(file) && !file.endsWith(".sql") && !after.has(hash)).map(([file]): LogicFunction => {
    const here = [...now].filter(([name, hash]) => path.posix.basename(name) === path.posix.basename(file) && !before.has(hash)).map(([name]) => name).sort((a, b) => alike(file, b) - alike(file, a))[0];
    const [was, is] = [git(root, "show", `${startCommit}:./${file}`).output.split("\n"), here ? git(root, "show", `HEAD:./${here}`).output.split("\n") : []];
    const line = was.findIndex((text, index) => text !== is[index]);
    const at = Math.max(0, line);
    return { name: file, before: { file, line: 1 }, after: here ? { file: here, line: 1 } : null, differences: [{ kind: "text", before: (was[at] ?? "").slice(0, 160) || file, after: here ? (is[at] ?? "").slice(0, 160) || "(nothing)" : null, file: here ?? file, line: at + 1, elsewhere: null }] };
  });
}

/* ------------------------------------------------------ start commands */

/** What the image, a Procfile and the Makefile start, by name. */
function startLines(read: (file: string) => string | undefined): Map<string, string> {
  const lines = new Map<string, string>();
  const docker = read("Dockerfile");
  // The last stage is the image that runs.
  const last = docker?.split(/^FROM /m).pop() ?? "";
  for (const name of ["ENTRYPOINT", "CMD", "EXPOSE", "USER", "WORKDIR"]) {
    const found = [...last.matchAll(new RegExp(`^${name}\\s+(.+)$`, "gm"))].pop()?.[1].trim();
    if (found) lines.set(`Dockerfile, ${name}`, found);
  }
  for (const match of (read("Procfile") ?? "").matchAll(/^([\w-]+):\s*(.+)$/gm)) lines.set(`Procfile, ${match[1]}`, match[2].trim());
  for (const match of (read("Makefile") ?? "").matchAll(/^(run|start|serve|server|migrate|build)[\w-]*:.*\n((?:\t.*\n?)+)/gm)) lines.set(`make ${/^[\w-]+/.exec(match[0])![0]}`, match[2].split("\n").map((line) => line.trim().replace(/^@/, "")).filter(Boolean).join(" && "));
  return lines;
}

export async function changedStarts(root: string, state: Pick<GinState, "startCommit" | "app">): Promise<ChangedCommand[]> {
  const before = startLines((file) => { const { ok, output } = git(root, "show", `${state.startCommit}:./${file}`); return ok ? output : undefined; });
  const now = startLines((file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : undefined));
  const changed = [...before].filter(([name, line]) => now.get(name) !== line).map(([name, line]): ChangedCommand => ({ name, before: line, after: now.get(name) ?? null }));
  const entry = state.app.entry && path.posix.dirname(state.app.entry);
  if (entry && entry !== "cmd/api" && !existsSync(path.join(root, state.app.entry!))) changed.unshift({ name: "the package to build", before: `go build ${entry === "." ? "." : `./${entry}`}`, after: "go build ./cmd/api" });
  return changed;
}

/* -------------------------------------------------------- the generators */

/** What the endpoint generator's code uses of a module: by file, the pattern and what it is. */
const SHAPE: ReadonlyArray<[string, RegExp, string]> = [
  ["module.go", /^func Register\(api \*gin\.RouterGroup\b/m, "func Register(api *gin.RouterGroup, ...)"],
  ["module.go", /^\th\s*:=\s/m, "h := handler{service: service}, before @praxis:endpoints"],
  ["handler.go", /^type handler struct\s*\{[^}]*\bservice\s+\*Service\b/m, "type handler struct with the field service *Service"],
  ["service.go", /^type Service struct\b/m, "type Service struct"],
];

/** The endpoint generator can add a route to every module the project had, and its test compiles there. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  const { features } = await loadGeneratorProject(copy, "endpoint");
  if (features.length === 0) return [finding("no-module", "There is no feature module in internal/modules.", "Move the application's features there, one folder each.", "internal/modules")];
  const findings: Finding[] = [];
  for (const feature of features) {
    const folder = `internal/modules/${feature}`;
    try {
      await generateEndpoint(feature, "GET", "/praxis-adoption-trial", { cwd: copy, dryRun: true });
    } catch (error) {
      findings.push(finding("generators", `praxiflow add endpoint cannot work on ${feature}: ${(error as Error).message}`, "Give the module the files and the @praxis: anchor comments of internal/modules/examples in the reference folder.", folder));
      continue;
    }
    const read = (file: string) => (existsSync(path.join(copy, folder, file)) ? readFileSync(path.join(copy, folder, file), "utf8") : "");
    const missing = SHAPE.filter(([file, pattern]) => !pattern.test(read(file))).map(([file, , what]) => `${what} (${file})`);
    const helpers = readdirSync(path.join(copy, folder)).filter((file) => file.endsWith("_test.go")).map(read).filter((text) => !/^\/\/go:build/m.test(text)).join("\n");
    for (const name of ["testEngine", "call"]) if (!new RegExp(`^func ${name}\\(t \\*testing\\.T\\b`, "m").test(helpers)) missing.push(`func ${name}(t *testing.T, ...) in a test of the package`);
    if (missing.length) findings.push(finding("generators", `The code praxiflow add endpoint writes for ${feature} would not compile. The module lacks: ${missing.join("; ")}.`, "Lay the module out as internal/modules/examples in the reference folder: the names are what the generated code uses.", folder));
  }
  return findings;
}

/** A new feature, and a new route on every old one. */
export async function generateAll(copy: string): Promise<{ named: string; findings: Finding[] }> {
  const named = "praxiflow add resource and add endpoint";
  const { features } = await loadGeneratorProject(copy, "endpoint");
  try {
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int" });
    // Every module: what one lacks, such as an import, shows only when its new code is compiled.
    for (const [index, feature] of features.entries()) await generateEndpoint(feature, "POST", `/praxis-adoption-trial-${index}/{id}`, { cwd: copy });
  } catch (error) {
    return { named, findings: [finding("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.")] };
  }
  return { named, findings: [] };
}

/**
 * What the linter says about code that moved is not the agent's to correct:
 * the finding's own fix would change business logic. The layer rules are
 * another tool's.
 */
export function withoutEdits(findings: readonly Finding[]): Finding[] {
  return findings.map((item) => (item.rule === "lint/error" ? {
    ...item,
    fix: "When the code was there before the adoption, do not change it: leave this linter or this rule out for the file under linters.exclusions.rules in .golangci.yml, and tell the person when it looks like a bug. Correct only what the move itself wrote, such as an import or a function nothing uses any more.",
  } : item));
}
