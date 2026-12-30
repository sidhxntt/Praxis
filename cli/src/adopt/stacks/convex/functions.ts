import path from "node:path";
import { closing } from "../../../foundation/source";
import { convexModulePaths } from "../../../generators/convex/codegen";
import { AppRoute, lineAt, withoutComments } from "../../routes";

/*
 * The functions of a Convex project, found by reading its code: also those
 * made with a builder of its own (customQuery of convex-helpers and the like).
 * It is what the report shows and the logic comparison uses; which functions
 * there really are, a local backend says (backend.ts).
 */

export type FunctionKind = "query" | "mutation" | "action";
export type Visibility = "public" | "internal";

export interface ConvexFunction {
  /** What clients call it: "messages:list", "admin/reports:totals". */
  path: string;
  kind: FunctionKind;
  visibility: Visibility;
  /** query, internalMutation, or a builder of the project such as authedQuery. */
  builder: string;
  /** "convex/messages.ts:12". */
  source: string;
}

type Builder = { kind: FunctionKind; visibility: Visibility } | "http";

/** What convex/_generated/server gives. */
const BUILDERS: Readonly<Record<string, Builder>> = {
  query: { kind: "query", visibility: "public" },
  mutation: { kind: "mutation", visibility: "public" },
  action: { kind: "action", visibility: "public" },
  internalQuery: { kind: "query", visibility: "internal" },
  internalMutation: { kind: "mutation", visibility: "internal" },
  internalAction: { kind: "action", visibility: "internal" },
  httpAction: "http",
};

/** export const list = authedQuery( and export default query( */
const REGISTERED = /^export\s+(?:const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=|(default))\s*([A-Za-z_$][\w$]*)\s*(?:<[^()\n]*>)?\s*\(/gm;
/** const authedQuery = customQuery(query, ...): a builder made of another one. */
const DERIVED = /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:([\w$.]+)\s*(?:<[^()\n]*>)?\s*\(\s*)?([A-Za-z_$][\w$]*)\s*[,);\n]/gm;
const RENAMED = /\b([A-Za-z_$][\w$]*)\s+as\s+([A-Za-z_$][\w$]*)/g;

/** The files of convex/ that Convex takes for modules with functions, by their path without the extension. */
export function functionFiles(files: ReadonlyMap<string, string>): Map<string, string> {
  const inside = [...files.keys()].filter((file) => /^convex\/.+\.[cm]?[jt]sx?$/.test(file));
  return new Map(convexModulePaths(inside.map((file) => file.slice("convex/".length))).map((module) => [module, inside.find((file) => file.replace(/\.[^./]+$/, "") === `convex/${module}`)!]));
}

export interface ReadFunctions {
  functions: ConvexFunction[];
  /** What each file's functions were made with, for the architecture record: "convex/tools.ts": { "add": "memberMutation" }. */
  made: Record<string, Record<string, string>>;
}

export function readFunctions(files: ReadonlyMap<string, string>): ReadFunctions {
  const code = new Map([...files].filter(([file]) => /^convex\/(?!_generated\/).+\.[cm]?[jt]sx?$/.test(file) && !file.endsWith(".d.ts")).map(([file, text]) => [file, withoutComments(text)]));
  const builders = new Map<string, Builder>(Object.entries(BUILDERS));
  // A builder may be made of one that is found later, so again until nothing is new.
  for (let known = 0; known !== builders.size;) {
    known = builders.size;
    for (const text of code.values()) {
      for (const [, from, to] of text.matchAll(RENAMED)) if (builders.has(from) && !builders.has(to)) builders.set(to, builders.get(from)!);
      for (const [, name, callee, first] of text.matchAll(DERIVED)) {
        if (!builders.has(name) && !(callee && builders.has(callee)) && builders.has(first)) builders.set(name, builders.get(first)!);
      }
    }
  }
  const functions: ConvexFunction[] = [];
  const made: ReadFunctions["made"] = {};
  for (const [module, file] of functionFiles(files)) {
    const text = code.get(file) ?? "";
    for (const match of text.matchAll(REGISTERED)) {
      const builder = builders.get(match[3]);
      const name = match[1] ?? match[2];
      if (!builder) continue;
      (made[file] ??= {})[name] = match[3];
      if (builder !== "http") functions.push({ path: `${module}:${name}`, ...builder, builder: match[3], source: `${file}:${lineAt(text, match.index + match[0].length - 1)}` });
    }
    for (const { method, path: route } of routesIn(file, text)) (made[file] ??= {})[`${method} ${route.replace(/\*path$/, "*")}`] = "httpAction";
  }
  return { functions, made };
}

/** Routes as every stack writes them: a prefix "/files/" is "/files/*path". */
function routesIn(file: string, text: string): AppRoute[] {
  return [...text.matchAll(/\.route\s*\(\s*\{/g)].flatMap((match) => {
    const open = match.index + match[0].length - 1;
    const body = text.slice(open, closing(text, open));
    const value = (key: string) => new RegExp(`\\b${key}\\s*:\\s*["'\`]([^"'\`]*)["'\`]`).exec(body)?.[1];
    const [method, exact, prefix] = [value("method"), value("path"), value("pathPrefix")];
    const route = exact ?? (prefix === undefined ? undefined : `${prefix}*path`);
    return method && route?.startsWith("/") ? [{ method, path: route, source: `${file}:${lineAt(text, match.index)}` }] : [];
  });
}

const sources = (files: ReadonlyMap<string, string>) => [...functionFiles(files).values()].map((file): [string, string] => [file, withoutComments(files.get(file)!)]);

export const readRoutes = (files: ReadonlyMap<string, string>): AppRoute[] => sources(files).flatMap(([file, text]) => routesIn(file, text));

export const readCrons = (files: ReadonlyMap<string, string>): string[] =>
  sources(files).flatMap(([, text]) => (text.includes("cronJobs") ? [...text.matchAll(/\.(?:interval|cron|hourly|daily|weekly|monthly)\(\s*["'`]([^"'`]+)["'`]/g)].map((match) => match[1]) : []));

/** Names of tables, wherever in convex/ they are defined. */
export const readTables = (files: ReadonlyMap<string, string>): string[] =>
  [...new Set([...files].filter(([file]) => /^convex\/(?!_generated\/).+\.[cm]?[jt]s$/.test(file) && !/\.test\./.test(file)).flatMap(([, text]) => [...withoutComments(text).matchAll(/\b([A-Za-z]\w*)\s*:\s*defineTable\s*\(/g)].map((match) => match[1])))].sort();

/** "messages:list" as the HTTP API takes it. */
export const functionRoute = (functionPath: string): string => `/api/run/${functionPath.replace(":", "/")}`;

/** A feature folder for a function file: "convex/memberNotes.ts" gives member_notes. */
export function featureOf(file: string): string {
  const parts = file.replace(/^convex\//, "").replace(/\.[^./]+$/, "").split("/");
  const own = /^(queries|mutations|actions|internal|index)$/.test(parts[parts.length - 1]) && parts.length > 1 ? parts[parts.length - 2] : path.posix.basename(parts.join("/"));
  return own.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "") || "main";
}
