import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { OpenPatch } from "../composer/compose";
import { parsePrismaModels } from "../generators/prisma";
import { parseYaml } from "./client/yaml";
import { displayModuleId } from "./modules";

/*
 * How a module's wiring meets a file the project has made its own.
 *
 * Modules wire in at two kinds of place: the @praxis: anchors, which every
 * project keeps (doctor checks them), and ordinary lines Praxis wrote, such
 * as the error handler in src/app.ts or the volumes of docker-compose.yml. An
 * adopted project, or an edited one, may not have the second kind word for
 * word. Then add places what can only go in one place, fits Compose text to
 * the project's own names, and returns the rest as steps. doctor reports a
 * module as unfinished, with the same steps, until its wiring is there.
 */

export const COMPOSE_FILE = "docker-compose.yml";
export const SCHEMA_FILE = "prisma/schema.prisma";

export interface WiringStep {
  file: string;
  module: string;
  do: string;
  code: string;
}

/* ------------------------------------------------------- the project's names */

type Service = { image?: unknown; environment?: unknown; ports?: unknown; healthcheck?: unknown; depends_on?: unknown };

/** What the project's Compose file calls the things Praxis's modules refer to. */
export interface ComposeNames {
  /** Each service, with the names under its environment and depends_on. */
  services: Map<string, Set<string>>;
  volumes: Set<string>;
  /** The API's service. */
  api: string;
  /** Whether the API writes its environment, and what it depends on, as lists. */
  lists: { environment: boolean; dependencies: boolean };
  /** Text Praxis writes, and what it is here. */
  replacements: Array<[RegExp, string]>;
  /** Environment lines the project gave its API; a worker started from the same image needs them too. */
  own: string[];
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});

function compose(text: string | undefined): { services: Record<string, Service>; volumes: string[] } | undefined {
  if (text === undefined) return undefined;
  try {
    const parsed = record(parseYaml(text, { anchors: true }));
    return { services: record(parsed.services) as Record<string, Service>, volumes: Object.keys(record(parsed.volumes)) };
  } catch {
    return undefined;
  }
}

/** Why the project's Compose file cannot be read; undefined when it can, or there is none. */
export async function composeProblem(root: string): Promise<string | undefined> {
  const text = await readFile(path.join(root, COMPOSE_FILE), "utf8").catch(() => undefined);
  try {
    if (text !== undefined) parseYaml(text, { anchors: true });
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

function environment(service: Service | undefined): Record<string, string> {
  const value = service?.environment;
  const pairs = Array.isArray(value) ? value.map((item) => String(item).split(/=([\s\S]*)/).slice(0, 2)) : Object.entries(record(value));
  return Object.fromEntries(pairs.map(([name, setting]) => [name, String(setting ?? "")]));
}

const keysOf = (service: Service): Set<string> => new Set([
  ...Object.keys(environment(service)),
  ...(Array.isArray(service?.depends_on) ? service.depends_on.map(String) : Object.keys(record(service?.depends_on))),
]);

/** The text of one service, from its name to the next. */
const block = (service: string): RegExp => new RegExp(`^ {2}${service.replace(/[.]/g, "\\.")}:.*\\n(?:(?: {4}.*| *#.*)?\\n)*`, "m");

/**
 * The names in the project's Compose file, or undefined when it has none or
 * cannot be read. `foundation` is the file as Praxis writes it for the
 * project's present modules, to tell the project's own variables apart.
 */
export async function composeNames(root: string, foundation: string | undefined, runtime: { service?: string; port?: number } = {}): Promise<ComposeNames | undefined> {
  const read = (file: string) => readFile(path.join(root, file), "utf8").catch(() => undefined);
  const text = await read(COMPOSE_FILE);
  const ours = compose(text);
  if (!text || !ours) return undefined;
  const { services, volumes } = ours;
  const api = runtime.service ?? "api";
  const env = environment(services[api]);
  const database = services.postgres ? "postgres" : Object.keys(services).find((name) => /(^|\/)(postgres|postgis|pgvector|timescaledb)\b/.test(String(services[name]?.image ?? "")));
  const published = Array.isArray(services[api]?.ports) ? /(\d+)$/.exec(String((services[api].ports as unknown[])[0]))?.[1] : undefined;
  const port = String(runtime.port ?? published ?? env.PORT ?? 4000);
  // A service without a health check never becomes healthy, so nothing may wait for that.
  const ready = (name: string) => `      ${name}:\n        condition: service_${services[name]?.healthcheck ? "healthy" : "started"}\n`;
  // The size nginx refuses is the one the API does (HTTP_BODY_LIMIT_BYTES), whose default may be the project's own.
  const bodyLimit = /HTTP_BODY_LIMIT_BYTES:.*[ (]([\d_]+)\),?$/m.exec(await read("src/config/index.ts") ?? "")?.[1].replace(/_/g, "");
  // Praxis's image has no shell or PATH, so its commands name Node by its path there.
  const image = await read("Dockerfile");
  const known = environment(compose(foundation)?.services.api);
  const apiText = block(api).exec(text)?.[0] ?? "";
  return {
    services: new Map(Object.entries(services).map(([name, service]) => [name, keysOf(service)])),
    volumes: new Set(volumes),
    api,
    lists: { environment: Array.isArray(services[api]?.environment), dependencies: Array.isArray(services[api]?.depends_on) },
    replacements: [
      ...(env.DATABASE_URL ? [[/postgres(?:ql)?:\/\/app:app@postgres:5432\/app/g, env.DATABASE_URL] as [RegExp, string]] : []),
      ...(services.migrate ? [] : [[/^ {6}migrate:\n {8}condition: .*\n/gm, database ? ready(database) : ""] as [RegExp, string]]),
      ...(database !== "postgres" ? [[/^ {6}postgres:\n {8}condition: .*\n/gm, database ? ready(database) : ""] as [RegExp, string]] : []),
      ...(image && !image.includes("distroless") ? [[/\/nodejs\/bin\/node/g, "node"] as [RegExp, string]] : []),
      [/\bapi:4000\b/g, `${api}:${port}`],
      ...(bodyLimit && bodyLimit !== "1048576" ? [[/client_max_body_size 1m;/g, `client_max_body_size ${bodyLimit};`] as [RegExp, string]] : []),
      ...(services[api] ? [[/^ {6}api:\n {8}condition: .*\n/gm, ready(api)] as [RegExp, string]] : []),
    ],
    own: Object.keys(env)
      .filter((name) => !(name in known) && !["NODE_ENV", "PORT", "DATABASE_URL"].includes(name))
      .map((name) => new RegExp(`^ {6}${name}: .*$`, "m").exec(apiText)?.[0] ?? `      ${name}: ${JSON.stringify(env[name])}`),
  };
}

/** Text Praxis writes for Docker Compose, with the project's own names. */
export function fitted(text: string, names: ComposeNames | undefined): string {
  return (names?.replacements ?? []).reduce((result, [from, to]) => result.replace(from, () => to), text);
}

/**
 * What a module adds at an anchor of docker-compose.yml, written the way the
 * project writes it: without what it has under the same name, as list items
 * where it uses lists, and with its own variables for a service that runs its
 * code.
 */
export function fittedAddition(addition: string, names: ComposeNames | undefined, kept: (name: string) => void): string {
  if (!names) return addition;
  const drop = (pattern: RegExp, has: { has(name: string): boolean } | undefined, text: string) => text.replace(pattern, (found: string, name: string) => {
    if (!has?.has(name)) return found;
    kept(name);
    return "";
  });
  if (addition.startsWith("      ")) {
    let result = drop(/^ {6}([\w.-]+):.*\n(?: {8}.*\n)*/gm, names.services.get(names.api), addition);
    if (names.lists.dependencies) result = result.replace(/^ {6}([\w.-]+):\n(?: {8}.*\n)+/gm, "      - $1\n");
    if (names.lists.environment) result = result.replace(/^ {6}([A-Z][A-Z0-9_]*): "?(.*?)"?$/gm, "      - $1=$2");
    return result;
  }
  return drop(/^ {2}([\w-]+):\n(?:(?: {4}.*)?\n)*/gm, names.services, addition)
    .replace(/^( {4}build:\n[\s\S]*? {6}DATABASE_URL: .*\n)/gm, (found) => found + names.own.map((line) => `${line}\n`).join(""));
}

/**
 * Variables that services Praxis wrote earlier need once another module joins
 * (the worker reads the object storage's), put under each service's
 * environment. `before` and `after` are a module's text without and with the
 * new one. Undefined when a service is not written the way it expects.
 */
export function withJobEnvironment(contents: string, before: string, after: string, names: ComposeNames | undefined): string | undefined {
  let result = contents;
  for (const [text, name] of [...fitted(after, names).matchAll(new RegExp(block("([\\w-]+)").source, "gm"))].map((match) => [match[0], match[1]])) {
    const had = new Set((block(name).exec(fitted(before, names))?.[0] ?? "").split("\n"));
    const ours = block(name).exec(result)?.[0];
    const lines = text.split("\n").filter((line) => /^ {6}[A-Z][A-Z0-9_]*: /.test(line) && !had.has(line) && !names?.services.get(name)?.has(line.trim().split(":")[0]));
    if (lines.length === 0) continue;
    if (!ours || !/^ {4}environment:\n {6}[A-Z]\w*:/m.test(ours)) return undefined;
    result = result.replace(ours, () => ours.replace(/^ {4}environment:\n/m, (line) => `${line}${lines.join("\n")}\n`));
  }
  return result;
}

/* ----------------------------------------------------------- finding a place */

/**
 * A module's text whose usual place is gone, put where it can only belong: an
 * import after the last import, a volume under `volumes`, a change to the
 * worker in the worker. Undefined when a person has to decide.
 */
export function placed(file: string, contents: string, find: string, replacement: string): string | undefined {
  if (commentOnly(file, { find, replacement })) return contents;
  if (file === COMPOSE_FILE && find.startsWith("      ")) {
    // The scheduler has the same lines; what modules change in a service of theirs is the worker's.
    const worker = block("worker").exec(contents)?.[0];
    if (worker?.split(find).length === 2) return contents.replace(worker, () => worker.replace(find, () => replacement));
  }
  if (!replacement.includes(find)) return undefined;
  const added = replacement.replace(find, "").split("\n").filter((line) => line.trim() !== "");
  if (/\.[cm]?tsx?$/.test(file) && added.length > 0 && added.every((line) => /^import .*;$/.test(line))) {
    const last = [...contents.matchAll(/^import\b[^;]*;\n/gm)].pop();
    if (!last) return undefined;
    const at = last.index! + last[0].length;
    return `${contents.slice(0, at)}${added.join("\n")}\n${contents.slice(at)}`;
  }
  if (file === COMPOSE_FILE && find.startsWith("volumes:\n") && added.every((line) => /^ {2}[\w-]+:$/.test(line))) {
    const fresh = added.filter((line) => !new RegExp(`^${line}`, "m").test(contents.split(/^volumes:.*$/m)[1] ?? ""));
    if (fresh.length === 0) return contents;
    return /^volumes:\s*$/m.test(contents)
      ? contents.replace(/^volumes:\s*$/m, (line) => `${line.trimEnd()}\n${fresh.join("\n")}`)
      : `${contents.replace(/\n*$/, "\n")}volumes:\n${fresh.join("\n")}\n`;
  }
  return undefined;
}

/** The module a patch belongs to, by the ID add takes: infra.compose holds the services of every capability. */
export function wiringModule(module: string, capability?: string): string {
  return displayModuleId(capability ? `capability.${capability}` : module);
}

/** What is left to do by hand for one place a module wires into. */
export function wiringStep(open: Omit<OpenPatch, "definition">): WiringStep {
  const { find, replacement } = open;
  const adds = replacement.includes(find);
  const shown = find.trimEnd().split("\n").map((line) => `  ${line}`).join("\n");
  return {
    file: open.path,
    module: wiringModule(open.module, open.capability),
    do: adds
      ? `Add the lines that are new here, where this file does the job that Praxis writes as\n${shown}\nKeep your own lines, and the names used here: praxiflow doctor looks for them.`
      : `This file does in its own words what Praxis writes as\n${shown}\nMake the same change to it, with the names used here: praxiflow doctor looks for them.`,
    code: replacement.replace(/^\n+|\s+$/g, ""),
  };
}

/** Tests modules bring of a limit the API may not have: what src/app.ts has when it does. */
const RATE_LIMITS = { sign: /\brateLimiter\s*\(/, name: "rate limits", source: "src/http/middleware/rate-limit.ts" };
const BODY_LIMIT = { sign: /\bbodyLimitBytes\b/, name: "body limit from its configuration", source: "src/http/middleware/body-limit.ts" };
const LIMIT_TESTS: ReadonlyArray<{ module: string; file: string; title: string; needs: typeof RATE_LIMITS }> = [
  { module: "cache.redis", file: "test/integration/cache.test.ts", title: "keeps rate-limit counters in Redis, shared by every app instance", needs: RATE_LIMITS },
  { module: "pro.capability.compliance-audit", file: "test/unit/audit.test.ts", title: "records mutations the rate limits refuse, brute-force logins included", needs: RATE_LIMITS },
  { module: "pro.capability.compliance-audit", file: "test/unit/audit.test.ts", title: "records a mutation the body limit refuses", needs: BODY_LIMIT },
];

/** An API that chose to have no such limit cannot pass a module's test of it. */
export async function limitSteps(modules: readonly string[], read: (file: string) => Promise<string | undefined>): Promise<WiringStep[]> {
  const app = await read("src/app.ts");
  if (app === undefined) return [];
  const steps: WiringStep[] = [];
  for (const { module, file, title, needs } of LIMIT_TESTS) {
    if (!modules.includes(module) || needs.sign.test(app)) continue;
    const text = await read(file);
    const at = text?.search(new RegExp(`  it\\((["'])${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`)) ?? -1;
    if (!text || at === -1) continue;
    steps.push({
      file,
      module: displayModuleId(module),
      do: `This API has no ${needs.name} (src/app.ts), and this test needs it. Remove the test and the imports only it uses, or give src/app.ts the limit of ${needs.source}.`,
      code: text.slice(at, text.indexOf("\n  });\n", at) + "\n  });".length),
    });
  }
  return steps;
}

/* ------------------------------------------------------------ is it there? */

const isScript = (file: string) => /\.[cm]?[jt]sx?$/.test(file);
const IMPORTS = /^import\b[^;]*;\n?/gm;
const KEYWORDS = new Set(["await", "async", "const", "delete", "false", "for", "from", "import", "let", "new", "null", "return", "throw", "true", "undefined"]);

/** The lines that do something: no comments and, in code, no imports unless there is nothing else. */
export function working(file: string, text: string): string {
  if (!isScript(file)) return text.replace(/^\s*#.*$/gm, "");
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*(\/\/|\*).*$/gm, "");
}

/** Code without what a formatter decides: spaces, line breaks, quotes, semicolons, trailing commas, brackets around one parameter. */
const unformatted = (code: string): string => code
  .replace(/["`]/g, "'")
  .replace(/\((\w+)\)\s*=>/g, "$1=>")
  .replace(/[\s;]+/g, "")
  .replace(/,(?=[)\]}])/g, "");

/**
 * Whether code has every line of a module's text, in order, however the
 * project's own formatter writes them. A text too short to be told apart from
 * other code never counts.
 */
export function hasReformatted(file: string, contents: string, inserted: string): boolean {
  if (!isScript(file)) return false;
  const lines = working(file, inserted).split("\n").map((line) => unformatted(line).replace(/,$/, "")).filter(Boolean);
  if (lines.join("").length < 12) return false;
  const have = unformatted(working(file, contents));
  let at = 0;
  for (const line of lines) {
    const found = have.indexOf(line, at);
    if (found === -1) return false;
    at = found + line.length;
  }
  return true;
}

/** The names and values a text uses, in order. Prose and member access (deps.audit) are the writer's own. */
function names(file: string, text: string): string[] {
  if (!isScript(file)) return text.match(/[A-Za-z_@/][\w@./-]{2,}/g) ?? [];
  const values: string[] = [];
  const code = text.replace(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g, (_, __, value: string) => {
    if (value.length > 2 && !/\s/.test(value)) values.push(value);
    return " ";
  });
  const parameters = new Set([...code.matchAll(/\(?(\w+)\)? =>/g)].map((match) => match[1]));
  const identifiers = (code.match(/[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*/g) ?? []).map((chain) => chain.split(".").pop()!);
  return [...values, ...identifiers.filter((name) => name.length > 2 && !KEYWORDS.has(name) && !parameters.has(name))];
}

function newNames(file: string, patch: Place): Set<string> {
  const before = new Set(names(file, working(file, patch.find)));
  return new Set(names(file, working(file, patch.replacement)).filter((name) => !before.has(name)));
}

export interface Place {
  find: string;
  replacement: string;
}

/** Whether a patch changes only comments, which a file in the project's own words does not need. */
const commentOnly = (file: string, { find, replacement }: Place) => working(file, find).replace(/\s+/g, "") === working(file, replacement).replace(/\s+/g, "");

/**
 * Whether a place the project wrote in its own words has a module's change:
 * every new name and value of it is in the file, as often as the module's
 * patches to that file (`all`) need it. Only for a place whose usual text is
 * gone; elsewhere doctor compares line by line. The module's own tests are
 * what prove that it works.
 */
export function wiredInOwnWords(file: string, contents: string, patch: Place, all: Place[]): boolean {
  if (commentOnly(file, patch)) return true;
  const imports = (text: string) => isScript(file) && working(file, text).replace(IMPORTS, "").trim() === "";
  const onlyImports = imports(patch.replacement);
  const have = names(file, onlyImports ? contents : working(file, contents).replace(IMPORTS, ""));
  const others = all.filter((other) => other !== patch && imports(other.replacement) === onlyImports).map((other) => newNames(file, other));
  const wanted = [...newNames(file, patch)];
  return wanted.length > 0
    && wanted.every((name) => have.filter((other) => other === name).length > others.filter((other) => other.has(name)).length);
}

/**
 * Whether the project's Compose file has everything an addition names: each
 * service with its variables and dependencies, each volume, each variable of
 * the API. Images, ports and limits are the project's own to change.
 */
export function composeHas(addition: string, names: ComposeNames): boolean {
  const text = fitted(addition, names);
  if (text.startsWith("      ")) {
    const wanted = [...text.matchAll(/^ {6}([\w.-]+):/gm)].map((match) => match[1]);
    return wanted.length > 0 && wanted.every((name) => names.services.get(names.api)?.has(name));
  }
  const services = compose(`services:\n${text}`)?.services ?? {};
  return Object.keys(services).length > 0 && Object.entries(services).every(([name, service]) =>
    // A volume is written like an empty service.
    (service ? [...keysOf(service)].every((key) => names.services.get(name)?.has(key)) && names.services.has(name) : names.volumes.has(name)));
}

/* ---------------------------------------------------------- real conflicts */

/** Where the project signs people in with code of its own, when it does and Praxis did not write it. */
export function ownSignIn(root: string): string | undefined {
  return ["src/http/middleware/auth.ts", "src/modules/auth"].find((file) => existsSync(path.join(root, file)));
}

/** Models a schema change would declare a second time. */
export function modelsTaken(schema: string, addition: string): string[] {
  const ours = parsePrismaModels(schema);
  return parsePrismaModels(addition).filter((model) => ours.some((other) => other.name === model.name || other.table === model.table)).map((model) => model.name);
}
