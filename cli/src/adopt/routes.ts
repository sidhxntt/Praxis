import path from "node:path";

/*
 * The routes an Express application registers, found by reading its code: the
 * start of the list the behaviour tests must cover. It follows routers through
 * imports, factories and use("/prefix", router). It cannot see a route whose
 * path is built at run time, so the agent completes the list and the person
 * confirms it.
 */

export interface AppRoute {
  method: string;
  path: string;
  /** Where it was found: "src/routes/users.ts:12". */
  source: string;
}

export interface FoundRoutes {
  routes: AppRoute[];
  /** Routes on a router that nothing found mounts; their paths may lack a prefix. */
  unmounted: AppRoute[];
}

const METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"];
const NAME = String.raw`[A-Za-z_$][\w$]*`;
const TEXT = String.raw`"[^"\n]*"|'[^'\n]*'|\x60[^\x60$\n]*\x60`;

/** The source with comments blanked, so commented-out code is not read. Strings and line numbers are kept. */
export function withoutComments(source: string): string {
  return source.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (found) =>
    found.startsWith("/") ? found.replace(/[^\n]/g, " ") : found);
}

export const lineAt = (text: string, index: number): number => text.slice(0, index).split("\n").length;

interface Mount {
  prefix: string;
  /** A router variable, or a function call that returns one. */
  target: string;
}

interface SourceFile {
  /** Variables that hold an app or a router. */
  routers: Set<string>;
  apps: Set<string>;
  routes: Array<{ on: string; method: string; path: string; line: number }>;
  mounts: Array<Mount & { on: string }>;
  /** Local name to the file it comes from and its name there ("default" for a default import). */
  imports: Map<string, { file: string; name: string }>;
  defaultExport?: string;
}

function readSource(file: string, contents: string, files: ReadonlySet<string>): SourceFile {
  const code = withoutComments(contents);
  const source: SourceFile = { routers: new Set(), apps: new Set(), routes: [], mounts: [], imports: new Map() };
  const all = (pattern: string) => [...code.matchAll(new RegExp(pattern, "g"))];

  for (const match of all(String.raw`import\s+(?:type\s+)?([^;"']+?)\s+from\s+["'](\.[^"']+)["']`)) {
    const target = resolveImport(file, match[2], files);
    if (!target) continue;
    const named = /\{([^}]*)\}/.exec(match[1]);
    for (const part of named?.[1].split(",") ?? []) {
      const [name, local] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/);
      if (name) source.imports.set(local ?? name, { file: target, name });
    }
    const fallback = new RegExp(`^(${NAME})`).exec(match[1].trim());
    if (fallback) source.imports.set(fallback[1], { file: target, name: "default" });
  }
  for (const match of all(String.raw`\b(?:const|let|var)\s+(${NAME})(?:\s*:\s*[^=\n]+)?\s*=\s*(?:await\s+)?(express\s*\(|(?:express\s*\.\s*)?Router\s*\()`)) {
    (match[2].startsWith("express") && !match[2].includes("Router") ? source.apps : source.routers).add(match[1]);
  }
  // A function that is handed the app or a router: (app: Express), (router: Router).
  for (const match of all(String.raw`[(,]\s*(${NAME})\s*:\s*(?:express\.)?(Express|Application|Router|IRouter)\b`)) source.routers.add(match[1]);
  source.defaultExport = new RegExp(String.raw`export\s+default\s+(${NAME})\s*;?\s*$`, "m").exec(code)?.[1];

  const on = [...source.apps, ...source.routers];
  if (on.length === 0) return source;
  const holder = `(${on.map((name) => name.replace(/\$/g, "\\$")).join("|")})`;
  const calls = new RegExp(String.raw`(?<![\w$."'])${holder}\s*\.\s*(${METHODS.join("|")})\s*\(\s*(${TEXT}|\[[^\]]*\])\s*,`, "g");
  for (const match of code.matchAll(calls)) {
    for (const text of match[3].match(new RegExp(TEXT, "g")) ?? []) {
      source.routes.push({ on: match[1], method: match[2], path: text.slice(1, -1), line: lineAt(code, match.index ?? 0) });
    }
  }
  // router.route("/x").get(...).post(...): each call of the chain.
  for (const match of code.matchAll(new RegExp(String.raw`(?<![\w$."'])${holder}\s*\.\s*route\s*\(\s*(${TEXT})\s*\)`, "g"))) {
    let at = (match.index ?? 0) + match[0].length;
    for (;;) {
      const call = new RegExp(String.raw`^\s*\.\s*(${METHODS.join("|")})\s*\(`).exec(code.slice(at));
      if (!call) break;
      source.routes.push({ on: match[1], method: call[1], path: match[2].slice(1, -1), line: lineAt(code, at + call[0].indexOf(".")) });
      at = callArguments(code, at + call[0].length).end;
    }
  }
  for (const match of code.matchAll(new RegExp(String.raw`(?<![\w$."'])${holder}\s*\.\s*use\s*\(`, "g"))) {
    const { parts } = callArguments(code, (match.index ?? 0) + match[0].length);
    const text = new RegExp(`^(?:${TEXT})$`).test(parts[0] ?? "") ? parts[0].slice(1, -1) : undefined;
    for (const part of text === undefined ? parts : parts.slice(1)) {
      const target = new RegExp(`^(${NAME})(?:\\s*\\(|$)`).exec(part);
      if (target) source.mounts.push({ on: match[1], prefix: text ?? "", target: target[1] });
    }
  }
  // registerUsers(app, deps): the routes of that function's parameter are the app's.
  for (const match of all(String.raw`(?<![\w$."'])(${NAME})\s*\(\s*(${NAME})\s*[,)]`)) {
    if (on.includes(match[2]) && source.imports.has(match[1])) source.mounts.push({ on: match[2], prefix: "", target: match[1] });
  }
  return source;
}

/** The arguments of a call, split at its top-level commas, from the character after "(", and where the call ends. */
function callArguments(code: string, start: number): { parts: string[]; end: number } {
  const parts: string[] = [];
  let depth = 0;
  let from = start;
  let index = start;
  for (; index < code.length; index += 1) {
    const character = code[index];
    if (character === '"' || character === "'" || character === "`") {
      index += 1;
      while (index < code.length && code[index] !== character) index += code[index] === "\\" ? 2 : 1;
      continue;
    }
    if ("([{".includes(character)) depth += 1;
    else if (depth === 0 && (character === ")" || character === ",")) {
      parts.push(code.slice(from, index).trim());
      from = index + 1;
      if (character === ")") break;
    } else if (")]}".includes(character)) depth -= 1;
  }
  return { parts: parts.filter(Boolean), end: index + 1 };
}

function resolveImport(from: string, specifier: string, files: ReadonlySet<string>): string | undefined {
  const base = path.posix.join(path.posix.dirname(from), specifier);
  const stem = base.replace(/\.[cm]?js$/, "");
  return [base, `${stem}.ts`, `${stem}.mts`, `${stem}.js`, `${base}/index.ts`, `${base}/index.js`].find((file) => files.has(file));
}

const joined = (...parts: string[]) => parts.filter((part) => part && part !== "/").join("").replace(/\/{2,}/g, "/") || "/";

/** Every route the code registers, with the prefixes it is mounted under. */
export function findRoutes(sources: ReadonlyMap<string, string>): FoundRoutes {
  const names = new Set(sources.keys());
  const files = new Map<string, SourceFile>();
  for (const [file, contents] of sources) files.set(file, readSource(file, contents, names));

  const routes = new Map<string, AppRoute>();
  const reached = new Set<string>();
  const visit = (file: string, variable: string, prefix: string, seen: readonly string[]): void => {
    const key = `${file}#${variable}`;
    const source = files.get(file);
    if (!source || seen.includes(key)) return;
    reached.add(key);
    for (const route of source.routes.filter((item) => item.on === variable)) {
      const found = { method: route.method.toUpperCase(), path: joined(prefix, route.path), source: `${file}:${route.line}` };
      if (!routes.has(`${found.method} ${found.path}`)) routes.set(`${found.method} ${found.path}`, found);
    }
    for (const mount of source.mounts.filter((item) => item.on === variable)) {
      for (const [target, name] of targetsOf(file, source, mount.target)) visit(target, name, joined(prefix, mount.prefix), [...seen, key]);
    }
  };
  /** The router variables a mounted name stands for. */
  const targetsOf = (file: string, source: SourceFile, name: string): Array<[string, string]> => {
    if (source.routers.has(name) || source.apps.has(name)) return [[file, name]];
    const imported = source.imports.get(name);
    const other = imported && files.get(imported.file);
    if (!imported || !other) return [];
    const exported = imported.name === "default" ? other.defaultExport : imported.name;
    if (exported && (other.routers.has(exported) || other.apps.has(exported))) return [[imported.file, exported]];
    // A re-export, an index file or a factory: every router of that file.
    if (exported && other.imports.has(exported)) return targetsOf(imported.file, other, exported);
    return [...other.routers].map((router) => [imported.file, router]);
  };

  for (const [file, source] of files) for (const app of source.apps) visit(file, app, "", []);
  const unmounted: AppRoute[] = [];
  for (const [file, source] of files) {
    for (const route of source.routes) {
      if (!reached.has(`${file}#${route.on}`)) unmounted.push({ method: route.method.toUpperCase(), path: route.path, source: `${file}:${route.line}` });
    }
  }
  const order = (a: AppRoute, b: AppRoute) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : 1);
  return { routes: [...routes.values()].sort(order), unmounted: unmounted.sort(order) };
}

/** An Express 5 path as a pattern for a request's path. */
export function routePattern(route: string): RegExp {
  return new RegExp(`^${pathPattern(route.replace(/(.)\/$/, "$1"))}/?$`);
}

function pathPattern(route: string): string {
  const escape = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return route
    .split(/(\{[^{}]*\}|\/?[*:][A-Za-z_]\w*|\*)/)
    .map((part) => {
      if (part.startsWith("{") && part.endsWith("}")) return `(?:${pathPattern(part.slice(1, -1))})?`;
      const wildcard = /^(\/?)([*:])/.exec(part);
      if (!wildcard) return escape(part);
      return `${wildcard[1]}${wildcard[2] === ":" ? "[^/]+" : ".+"}`;
    })
    .join("");
}

/** The listed route a request belongs to: the one with the fewest parameters that matches. */
export function routeOf<T extends { method: string; path: string }>(routes: readonly T[], method: string, pathname: string): T | undefined {
  return routes
    .filter((route) => (route.method === "ALL" || route.method === method || (method === "HEAD" && route.method === "GET")) && routePattern(route.path).test(pathname))
    .sort((left, right) => (left.path.match(/[:*]/g)?.length ?? 0) - (right.path.match(/[:*]/g)?.length ?? 0))[0];
}
