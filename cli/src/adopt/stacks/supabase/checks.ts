import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { GeneratorError, generateMigration, generateResource, generateSupabaseFunction, generateSupabaseRpc } from "../../../generators";
import { AUTH_MODES, functionNames, renderDenoJson, renderHandler, renderIndex } from "../../../generators/supabase/functionFiles";
import { isSupabaseProject } from "../../../generators/supabase/project";
import { createPathMatcher, Tree } from "../../../lifecycle/tree";
import type { Finding } from "../../../verify/types";
import { BEHAVIOUR } from "../../behaviour";
import { compareFunctions } from "../../functions";
import type { CodeUnit, LogicReport } from "../../logic";
import { readTypescript } from "../../logicTypescript";
import { git, readText } from "../../repository";
import { withoutComments } from "../../routes";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, finding, FoundationPlan } from "../../stack";
import { coveredFindings } from "../../steps";
import { acceptance, accepts, migrationName } from "./database";
import { CONFIG, EdgeFunction, edgeFunctions, FUNCTIONS, functionVariables, isTestFile, MIGRATIONS, migrationsOf } from "./detect";
import { functionRoute, setNames, SupabaseState } from "./state";
import { checksJwt, parseSettings } from "./toml";

/*
 * The checks of a Supabase adoption: config.toml against what it was, new
 * migrations, the comparison of the functions, the commands, and the
 * generators. The database itself is compared in run.ts.
 */

/* ------------------------------------------------------------- reading it */

export function settingsOf(root: string): Map<string, string> {
  return parseSettings(readText(path.join(root, CONFIG)) ?? "");
}

/** The files of the commit the adoption started from. */
const filesAtStart = (root: string, startCommit: string, ...only: string[]): string[] => git(root, "ls-tree", "-r", "-z", "--name-only", startCommit, "--", ...only).output.split("\0").filter(Boolean);
const filesNow = (root: string, ...only: string[]): string[] => git(root, "ls-files", "-z", "--", ...only).output.split("\0").filter(Boolean);

/** Migrations that were not there when the adoption started. */
const addedMigrations = (root: string, startCommit: string): string[] =>
  migrationsOf(git(root, "diff", "--name-only", "--no-renames", "--relative", "--diff-filter=A", startCommit, "HEAD", "--", MIGRATIONS).output.split("\n"));

/* ----------------------------------------------------- before anything runs */

/** Where a function's files are may change; what the platform does with it may not. */
const PLACES = /^functions\.[^.]+\.(?:entrypoint|import_map|static_files(?:\..*)?)$/;

/** What is not as it was in config.toml, the functions and the list of migrations. */
interface Changes {
  before: Map<string, string>;
  now: Map<string, string>;
  old: EdgeFunction[];
  functions: EdgeFunction[];
  gone: string[];
  added: string[];
  /** Functions that are there still, with another verify_jwt. */
  verifyJwt: string[];
  settings: string[];
  /** The last migration there was. */
  last: string;
  /** Those that are new. */
  migrations: string[];
}

function changesOf(root: string, state: Pick<SupabaseState, "startCommit">): Changes {
  const before = parseSettings(git(root, "show", `${state.startCommit}:./${CONFIG}`).output);
  const old = edgeFunctions(filesAtStart(root, state.startCommit), before);
  const now = settingsOf(root);
  const functions = edgeFunctions(filesNow(root), now);
  const there = (name: string) => functions.some((item) => item.name === name && item.entry);
  const added = functions.filter(({ name }) => !old.some((item) => item.name === name)).map((item) => item.name);
  const settings = [...new Set([...before.keys(), ...now.keys()])].filter((key) => {
    const [, name, setting] = /^functions\.([^.]+)\.(.+)$/.exec(key) ?? [];
    // The settings of a function that is new or gone are named with it.
    if (PLACES.test(key) || setting === "verify_jwt" || (name && added.includes(name))) return false;
    // A block that says what is so anyway changes nothing.
    if (setting === "enabled") return (before.get(key) ?? "true") !== (now.get(key) ?? "true");
    return before.get(key) !== now.get(key);
  });
  return {
    before, now, old, functions, added, settings,
    gone: old.filter(({ name }) => !there(name)).map((item) => item.name),
    verifyJwt: old.filter(({ name, verifyJwt }) => there(name) && checksJwt(now, name) !== verifyJwt).map((item) => item.name),
    last: migrationsOf(filesAtStart(root, state.startCommit, MIGRATIONS)).pop() ?? "none",
    migrations: addedMigrations(root, state.startCommit),
  };
}

const functionName = (name: string) => `function ${name}`;
const settingName = (key: string) => `setting ${key}`;
const jwtKey = (name: string) => `functions.${name}.verify_jwt`;

/** The names under which these changes can be accepted. */
export function acceptable(root: string, state: Pick<SupabaseState, "startCommit">): string[] {
  const { gone, added, verifyJwt, settings, migrations } = changesOf(root, state);
  return [...migrations.map(migrationName), ...[...gone, ...added].map(functionName), ...[...verifyJwt.map(jwtKey), ...settings].map(settingName)];
}

function changeFindings(root: string, state: SupabaseState): Finding[] {
  const changes = changesOf(root, state);
  const { before, now, old } = changes;
  const open = (what: string) => !accepts(state.accepted ?? [], what);
  const meanwhile = (...what: string[]) => ` If it came from the main branch meanwhile, ask the person, then add this to "accepted" in ${ADOPTION_FILE} with the reason: ${acceptance(what)}`;
  const findings: Finding[] = [];
  for (const { name, verifyJwt } of old) {
    if (changes.gone.includes(name) && open(functionName(name))) {
      findings.push(finding("function-gone", `The function ${name} is gone. Its folder is its public address, ${functionRoute(name)}, and clients outside the repository call it.`, `Put it back under ${FUNCTIONS}/${name}/, with the same name. What several functions share goes to ${FUNCTIONS}/_shared.${meanwhile(functionName(name))}`, `${FUNCTIONS}/${name}`));
    } else if (changes.verifyJwt.includes(name) && open(settingName(jwtKey(name)))) {
      findings.push(finding("verify-jwt-changed", `verify_jwt of the function ${name} was ${verifyJwt} and is ${!verifyJwt}.`, `Put it back: who may call a function is not the adoption's to change. When it looks unsafe, tell the person.${meanwhile(settingName(jwtKey(name)))}`, CONFIG));
    }
  }
  for (const name of changes.added.filter((item) => open(functionName(item)))) {
    findings.push(finding("function-added", `The function ${name} is new. It would be deployed with the others and answer at ${functionRoute(name)}.`, `Take it out; a new function is a change of its own, after the adoption: praxiflow add function. Code that is no function goes to ${FUNCTIONS}/_shared.${meanwhile(functionName(name))}`, `${FUNCTIONS}/${name}`));
  }
  const settings = changes.settings.filter((key) => open(settingName(key)));
  if (settings.length) {
    findings.push(finding("config-changed", `${CONFIG} does not say what it said:\n${settings.slice(0, 20).map((key) => `- ${key} was ${before.get(key) ?? "not set"} and is ${now.get(key) ?? "not set"}`).join("\n")}${settings.length > 20 ? `\nand ${settings.length - 20} more` : ""}`, `Put these settings back. Only comments, the @praxis:functions line and the paths of a function's files may change.${meanwhile(...settings.slice(0, 20).map(settingName))}`, CONFIG));
  }
  for (const file of changes.migrations.filter((item) => open(migrationName(item)))) {
    findings.push(finding("migration-added", "This migration is new. The database after an adoption is exactly the one before it, so an adoption has no migration.", `Take it out, and add it as a change of its own when the adoption is finished.${meanwhile(migrationName(file))}`, `${MIGRATIONS}/${file}`));
  }
  // The rest is about what was accepted, once that is settled.
  return findings.length ? findings : adoptedFindings(state, changes);
}

/**
 * "adopted" decides what doctor and verify leave alone for good, so it says
 * what the start commit had, and what was accepted from the main branch since:
 * that may be applied or deployed already, and is as old as the rest.
 */
function adoptedFindings(state: SupabaseState, { before, now, old, gone, added, last, migrations }: Changes): Finding[] {
  const jwtNow = (name: string) => added.includes(name) || accepts(state.accepted ?? [], settingName(jwtKey(name)));
  const names = [...old.map((item) => item.name).filter((name) => !gone.includes(name)), ...added].sort();
  const adopted: SupabaseState["adopted"] = {
    lastMigration: [last, ...migrations].sort().pop()!,
    functions: Object.fromEntries(names.map((name) => [name, { verifyJwt: checksJwt(jwtNow(name) ? now : before, name) }])),
  };
  const same = names.length === Object.keys(state.adopted.functions).length && names.every((name) => state.adopted.functions[name]?.verifyJwt === adopted.functions[name].verifyJwt);
  if (same && state.adopted.lastMigration === adopted.lastMigration) return [];
  return [finding("adopted-changed", `"adopted" is not what the project had when the adoption started, with what was accepted since. doctor and verify leave alone for good what it names, and hold everything else to Praxis's rules.`, `Write this in its place: ${JSON.stringify(adopted)}`, ADOPTION_FILE)];
}

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^supabase\/functions\/(?:deno\.json|_shared\/(?:config|http|auth|clients|observability)\.ts|_shared\/operational_policy\.json)$|^types\/database\.ts$|^supabase\/\.env\.example$|^supabase\/config\.toml$|^package\.json$/;

export async function inspectSupabase(root: string, state: SupabaseState, plan: FoundationPlan): Promise<Finding[]> {
  if (state.stage === "behaviour") return [];
  const findings = changeFindings(root, state);
  if (state.stage === "foundation") return findings;
  const before = state.started?.environment;
  const now = setNames(state);
  if (before && JSON.stringify(before) !== JSON.stringify(now)) {
    findings.push(finding("start-changed", `The functions ran with these variables: ${before.join(", ") || "none"}. Now they are given ${now.join(", ") || "none"}. The present hosting sets the old ones only.`, "Read every variable under the name it had, and give a new one a default in the code.", ADOPTION_FILE));
  }
  return [...findings, ...coveredFindings(state.exclude, plan.tree.keys(), NEEDED), ...ignoredFindings(root, state, plan), ...rootImportFindings(root, state), ...oldPathFindings(root, state)];
}

/** Files Git would not commit: they would be there for you, and missing in every clone. */
function ignoredFindings(root: string, state: SupabaseState, plan: FoundationPlan): Finding[] {
  const excluded = createPathMatcher(state.exclude);
  const files = [...plan.tree.keys()].filter((file) => !excluded(file));
  // A pattern for a folder, such as .agents/, fits only what Git can see is one, and before stage 4 these are not there: so their folders are asked about too.
  const folders = (file: string) => file.split("/").slice(0, -1).map((_, index, parts) => `${parts.slice(0, index + 1).join("/")}/`);
  // <file>:<line>:<pattern> TAB <path>; a pattern that starts with "!" lets it through.
  const hidden = new Set(git(root, "check-ignore", "--verbose", "--", ...new Set(files.flatMap((file) => [file, ...folders(file)]))).output.split("\n")
    .map((line) => /^.*?:\d+:(.*)\t(.*)$/.exec(line)).filter((match) => match && !match[1].startsWith("!") && (!match[2].endsWith("/") || match[1].endsWith("/"))).map((match) => match![2]));
  const known = new Set(filesNow(root));
  const ignored = files.filter((file) => !known.has(file) && [file, ...folders(file)].some((item) => hidden.has(item)));
  return ignored.length ? [finding("ignored-file", `Git ignores files a Praxis project has, so they would be missing in every clone: ${ignored.join(", ")}.`, `Let .gitignore leave them out of its patterns: for a folder that is ignored as a whole, write "folder/*" and below it "!folder/file". To do without one, list it under "exclude" in ${ADOPTION_FILE}.`, ".gitignore")] : [];
}

/** Lines that test, start or deploy the project are in these. */
const COMMAND_FILES = /^(?:package\.json|[Mm]akefile|[Jj]ustfile|Taskfile\.ya?ml|deno\.jsonc?|\.github\/workflows\/[^/]+|\.gitlab-ci\.yml|(?:scripts|bin)\/.+\.(?:sh|[cm]?[jt]s))$/;

/** What generated functions and their tests import, and from where. */
const GENERATED_IMPORTS = (JSON.parse(renderDenoJson()) as { imports: Record<string, string> }).imports;

/** deno test at the root reads the deno.json there, and would fail with the first function praxiflow add function writes. */
function rootImportFindings(root: string, state: SupabaseState): Finding[] {
  const file = ["deno.json", "deno.jsonc"].find((name) => readText(path.join(root, name)) !== undefined);
  if (!file) return [];
  const commands = [state.tests.functions ?? "", ...filesNow(root).filter((name) => COMMAND_FILES.test(name)).map((name) => readText(path.join(root, name)) ?? "")].join("\n");
  // One that names another configuration, or tests that no new function is among, is not affected.
  const everything = (rest: string) => {
    const paths = rest.split(/[\s"',]+/).filter((word) => word && !word.startsWith("-"));
    return paths.length === 0 || paths.some((word) => /^(?:\.\/)?(?:\.|supabase\/?|supabase\/functions\/?(?:\*.*)?)?$/.test(word));
  };
  const tests = [...commands.matchAll(/\bdeno test\b([^&|;#\n]*)/g)].map((match) => match[1].replace(/["',]*\s*$/, "")).filter((rest) => !/(?:^|\s)(?:--config|-c)[\s=]/.test(rest) && everything(rest));
  const text = readText(path.join(root, file))!;
  if (tests.length === 0 || /"importMap"\s*:/.test(text)) return [];
  const missing = Object.entries(GENERATED_IMPORTS).filter(([name]) => !text.includes(`"${name}"`));
  return missing.length ? [finding("root-imports", `"deno test${tests[0]}" reads this file, and it does not say where ${missing.map(([name]) => name).join(" and ")} ${missing.length === 1 ? "is" : "are"}, which the functions and tests of praxiflow add function import. The command would fail after the first one.`, `Add ${missing.map(([name, from]) => `"${name}": "${from}"`).join(", ")} to its "imports", or run that command with --config ${FUNCTIONS}/deno.json.`, file)] : [];
}

/** A command or a script that names a file of a function where it was. */
function oldPathFindings(root: string, state: SupabaseState): Finding[] {
  const now = new Set(filesNow(root));
  const moved = new Set(filesAtStart(root, state.startCommit, FUNCTIONS).filter((file) => !now.has(file)));
  if (moved.size === 0) return [];
  const reads = /(?:^|\/)(?:[Mm]akefile|[Jj]ustfile|Dockerfile)$|\.(?:sh|bash|zsh|py|rb|[cm]?[jt]sx?|jsonc?|ya?ml|toml)$/;
  return [...now].filter((file) => reads.test(file) && !file.startsWith(`${FUNCTIONS}/`) && !file.startsWith(`${BEHAVIOUR}/`) && ![ADOPTION_FILE, ANSWERS_FILE].includes(file)).flatMap((file) =>
    (readText(path.join(root, file)) ?? "").split("\n").flatMap((line, index) => {
      const old = [...new Set([...line.matchAll(/supabase\/functions\/[\w./-]*\w/g)].map((match) => match[0]).filter((name) => moved.has(name)))];
      return old.length ? [finding("old-path", `This line names ${old.join(", ")}, which ${old.length === 1 ? "is" : "are"} not there any more.`, "Name the file where it is now, and change nothing else.", file, index + 1)] : [];
    }));
}

/* ------------------------------------------------------- business logic */

/** The project's own TypeScript and JavaScript: no tests, settings or generated types. */
const isCode = (file: string): boolean => /\.[cm]?[jt]sx?$/.test(file) && !/\.d\.[cm]?ts$|(^|\/)(node_modules|generated|test|tests)\/|^types\/|\.config\./.test(file) && !isTestFile(file);

export async function movedLogic(root: string, state: Pick<SupabaseState, "startCommit">, foundation: Tree): Promise<LogicReport> {
  const report = await compareFunctions(root, state.startCommit, foundation, { isCode, read: readTypescript, connect: nameHandlers });
  const functions = withoutMovedReads(report.functions, codeAtStart(root, state.startCommit), codeNow(root));
  return { ...report, moved: report.moved + report.functions.length - functions.length, functions: [...functions, ...changedClients(root, state)] };
}

const codeAtStart = (root: string, startCommit: string) => new Map(filesAtStart(root, startCommit, FUNCTIONS).filter(isCode).map((file) => [file, git(root, "show", `${startCommit}:./${file}`).output]));
const codeNow = (root: string) => new Map(filesNow(root, FUNCTIONS).filter(isCode).map((file) => [file, readText(path.join(root, file)) ?? ""]));

/**
 * The list without the names of variables that are read in another file of the
 * same Edge Function now: index.ts reads the environment and hands the values
 * on, so the name leaves the code that uses the value. That is what the steps
 * ask for, in every function.
 */
function withoutMovedReads(functions: LogicReport["functions"], before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): LogicReport["functions"] {
  const reads = (files: ReadonlyMap<string, string>) => {
    const reached = filesOfFunctions(files);
    return (name: string) => new Set((reached.get(name) ?? []).flatMap((file) => functionVariables(files.get(file)!)));
  };
  const [old, now] = [reads(before), reads(after)];
  return functions.map((item) => {
    const owner = /^supabase\/functions\/([^_/][^/]*)\//.exec(item.before?.file ?? "")?.[1];
    if (!owner) return item;
    const [had, has] = [old(owner), now(owner)];
    // Praxis's loadPlatformConfig reads these three.
    const still = (name: string) => had.has(name) && (has.has(name) || /^SUPABASE_(?:URL|ANON_KEY|SERVICE_ROLE_KEY)$/.test(name));
    return { ...item, differences: item.differences.filter(({ kind, before: text, after: next }) => !(kind === "text" && next === null && text !== null && still(text.replace(/^"|"$/g, "")))) };
  }).filter((item) => item.differences.length > 0);
}

/** Praxis's own, which hold both keys for every function: which one a function takes is in its own code. */
const BOTH_KEYS = /^supabase\/functions\/_shared\/(?:clients|config|auth)\.ts$/;

/** The files of each function, and those they import, directly or not: shared code, and in old code files of other functions. */
function filesOfFunctions(files: ReadonlyMap<string, string>): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of files.keys()) {
    const name = /^supabase\/functions\/([^_/][^/]*)\//.exec(file)?.[1];
    if (name) found.set(name, [...(found.get(name) ?? []), file]);
  }
  for (const reached of found.values()) {
    for (const file of reached) {
      for (const [, target] of withoutComments(files.get(file)!).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.\.?\/[^"'\n]+)["']/g)) {
        const next = path.posix.join(path.posix.dirname(file), target);
        // The list grows while it is read.
        if (files.has(next) && !BOTH_KEYS.test(next) && !reached.includes(next)) reached.push(next);
      }
    }
  }
  return found;
}

/** Whether the code asks the database as the caller, or past every access rule. */
const CLIENTS = { "the service role, past every access rule": /service_?role|\bserviceClient\b|\badmin\w*client\b|\bcreateAdmin/i, "the caller's or the public key, under the access rules": /anon_?key|publishable_?key|\buserClient\b/i } as const;

/**
 * A function that reaches the database with another key than before. The two
 * clients of _shared/clients.ts are Praxis's own code, so that one took the
 * place of the other would not show among the names that are new.
 */
function changedClients(root: string, { startCommit }: Pick<SupabaseState, "startCommit">): LogicReport["functions"] {
  const uses = (files: ReadonlyMap<string, string>) => new Map([...filesOfFunctions(files)].map(([name, reached]) => {
    const kinds = new Map<string, { file: string; line: number; code: string }>();
    for (const file of reached) {
      withoutComments(files.get(file)!).split("\n").forEach((line, index) => {
        if (/^\s*(?:import\b|export .* from\b)/.test(line)) return;
        for (const [kind, pattern] of Object.entries(CLIENTS)) if (pattern.test(line) && !kinds.has(kind)) kinds.set(kind, { file, line: index + 1, code: line.trim().slice(0, 160) });
      });
    }
    return [name, kinds] as const;
  }));
  const old = uses(codeAtStart(root, startCommit));
  const now = uses(codeNow(root));
  return [...old].flatMap(([name, before]) => {
    const after = now.get(name) ?? new Map<string, { file: string; line: number; code: string }>();
    return Object.keys(CLIENTS).filter((kind) => before.has(kind) !== after.has(kind)).map((kind) => {
      const [was, is] = [before.get(kind), after.get(kind)];
      const { file, line } = (is ?? was)!;
      return {
        name: `${functionRoute(name)} ${is ? "asks the database with" : "does not ask the database any more with"} ${kind}`,
        before: was ? { file: was.file, line: was.line } : null,
        after: is ? { file: is.file, line: is.line } : null,
        differences: [{ kind: "call" as const, before: was?.code ?? null, after: is?.code ?? null, file, line, elsewhere: null }],
      };
    });
  });
}

/**
 * What answers a function's requests: the handler in the old index.ts, with a
 * name or without, and now the function index.ts gives to serve, which reaches
 * the handler wherever it is.
 */
export function nameHandlers(old: readonly CodeUnit[], now: readonly CodeUnit[]): void {
  const answering = (units: readonly CodeUnit[], better: (left: CodeUnit, right: CodeUnit) => number) => {
    const candidates = new Map<string, CodeUnit[]>();
    for (const unit of units) {
      const name = /^supabase\/functions\/([^_/][^/]*)\/(?:index|handler)\.[cm]?[jt]sx?$/.exec(unit.file)?.[1];
      if (name && !unit.parent && unit.kind === "function" && (unit.name === "" || /^handle[A-Z]?\w*$|^handler$/.test(unit.name))) candidates.set(name, [...(candidates.get(name) ?? []), unit]);
    }
    for (const [name, found] of candidates) found.sort(better)[0].route = functionRoute(name);
  };
  const entry = (unit: CodeUnit) => (/\/index\.\w+$/.test(unit.file) ? 0 : 2) + (unit.name === "" ? 0 : 1);
  answering(old, (left, right) => right.facts.length - left.facts.length);
  answering(now, (left, right) => entry(left) - entry(right));
}

/** Lines that start, test or deploy the project. */
const COMMAND = /\bsupabase\s+(?:start|functions|db\s+push|secrets|link|migration\s+up|deploy)\b|--no-verify-jwt|\bdeno\s+(?:run|task|deploy)\b/;

/** They are in package.json, a Makefile, a workflow or a script; a host or a person may run one by its name. */
export async function changedSupabaseCommands(root: string, state: Pick<SupabaseState, "startCommit">): Promise<ChangedCommand[]> {
  const lines = (text: string) => text.split("\n").map((line) => line.trim().replace(/,$/, "")).filter((line) => COMMAND.test(line) && !/^(?:#|\/\/)/.test(line));
  return git(root, "ls-tree", "-r", "-z", "--name-only", state.startCommit).output.split("\0").filter((file) => COMMAND_FILES.test(file)).flatMap((file) => {
    const before = lines(git(root, "show", `${state.startCommit}:./${file}`).output);
    const now = lines(readText(path.join(root, file)) ?? "");
    const fresh = now.filter((line) => !before.includes(line));
    return [...new Set(before)].filter((line) => !now.includes(line)).map((line) => {
      // The same script or the same command with other arguments.
      const start = /^(?:"[^"]+":|\S+\s+\S+\s+\S+)/.exec(line)?.[0] ?? line;
      return { name: file, before: line, after: fresh.find((other) => other.startsWith(start)) ?? null };
    });
  });
}

/* -------------------------------------------------------- the generators */

/** What generated code imports from _shared, by file: the names a project's own version of it must have. */
export function sharedNames(): Map<string, Set<string>> {
  const names = new Map<string, Set<string>>();
  for (const mode of AUTH_MODES.filter((item) => item !== "public")) {
    for (const text of [renderIndex(functionNames("trial", mode), mode), renderHandler(functionNames("trial", mode), mode)]) {
      for (const [, list, file] of text.matchAll(/import (?:type )?\{([^}]*)\} from "\.\.\/_shared\/([\w.]+)"/g)) {
        const known = names.get(file) ?? new Set<string>();
        for (const name of list.split(",").map((item) => item.trim().replace(/^type /, "")).filter(Boolean)) known.add(name);
        names.set(file, known);
      }
    }
  }
  return names;
}

/** Writes the lockfile of the functions again, with what generated tests import. */
export const LOCK_COMMAND = `deno install --config ${FUNCTIONS}/deno.json --frozen=false --entrypoint "${FUNCTIONS}/**/*.ts" ${GENERATED_IMPORTS["@std/assert"]}`;

/** The function generator finds its place in config.toml, and the shared code it writes for. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  if (!(await isSupabaseProject(copy))) return [finding("generators", "The copy is not a Supabase project the generators know.", "Correct praxis.adoption.json.")];
  const findings: Finding[] = [];
  for (const [file, names] of sharedNames()) {
    const target = `${FUNCTIONS}/_shared/${file}`;
    const text = readText(path.join(copy, target));
    const missing = [...names].filter((name) => !text || !new RegExp(`\\bexport\\s+(?:async\\s+)?(?:function|const|class|interface|type)\\s+${name}\\b|\\bexport\\s+(?:type\\s+)?\\{[^}]*\\b${name}\\b`).test(text));
    if (missing.length) findings.push(finding("generators", text === undefined ? "praxiflow add function writes code that imports this file, and it is not there." : `praxiflow add function writes code that imports ${missing.join(", ")} from this file, and it exports no such name.`, "Take the file of the reference folder, and keep your own exports beside its: both can be in one file.", target));
  }
  // Its tests import @std/assert, and the lockfile is frozen: this would show only after the last stage's long run.
  const config = `${FUNCTIONS}/deno.json`;
  const assertion = /"@std\/assert"\s*:\s*"([^"]+)"/.exec(readText(path.join(copy, config)) ?? "")?.[1];
  const lock = readText(path.join(copy, FUNCTIONS, "deno.lock"));
  if (!assertion) findings.push(finding("generators", "The tests praxiflow add function writes import @std/assert, and the \"imports\" of this file do not have it.", `Add "@std/assert": "${GENERATED_IMPORTS["@std/assert"]}".`, config));
  else if (lock !== undefined && !lock.includes(`"${assertion}"`)) findings.push(finding("generators", `The tests praxiflow add function writes import ${assertion}, and this lockfile, which is frozen, does not have it: no test of the project imports it yet.`, `Write it again: ${LOCK_COMMAND.replace(/jsr:\S+$/, assertion)}`, `${FUNCTIONS}/deno.lock`));
  try {
    await generateSupabaseFunction("praxis_trial", { cwd: copy, auth: "webhook", dryRun: true });
  } catch (error) {
    if (!(error instanceof GeneratorError)) throw error;
    findings.push(finding("generators", `praxiflow add function cannot work here: ${error.message}`, `Add the two comment lines at the end of ${CONFIG}, as in the reference folder, and give the project a supabase/.env.example.`, CONFIG));
  }
  return findings;
}

/** A function of every kind, a table, an RPC and a migration, on the copy. */
export async function generateAll(copy: string): Promise<{ named: string; findings: Finding[] }> {
  const named = "praxiflow add function, resource, rpc and migration";
  try {
    for (const mode of AUTH_MODES.filter((item) => item !== "public")) await generateSupabaseFunction(`praxis_trial_${mode}`, { cwd: copy, auth: mode });
    // The types are made once, by the last one that needs a database: each time starts one.
    const later = { generateTypes: async () => readFileSync(path.join(copy, "types/database.ts"), "utf8") };
    await generateSupabaseRpc("praxis_trial_sum", { cwd: copy, role: "service_role", supabase: later });
    await generateMigration("praxis_trial_empty", { cwd: copy });
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int" });
  } catch (error) {
    return { named, findings: [finding("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.")] };
  }
  return { named, findings: [] };
}

/** The files of a folder, below it, with "/" between the parts. */
export const filesBelow = (root: string, folder: string): string[] =>
  readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => path.relative(root, path.join(entry.parentPath ?? entry.path, entry.name)).split(path.sep).join("/")).sort();
