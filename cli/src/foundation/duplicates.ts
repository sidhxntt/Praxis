/**
 * Likely copies: a function in a feature module with the same body as one in
 * another module or in a shared layer, and the same parameters. Only a note,
 * and a quiet one: formatting and comments do not count, small functions,
 * methods and tests are left out, and so is a function that uses a name its own
 * module defines, because the same words mean something else in another one.
 */
import { matchesAnyGlob } from "./glob";
import { backendRelative, featureForPath, importAccess, layerById, layerForPath, projectPath } from "./model";
import { closing, lineAt, maskSource } from "./source";
import { ArchitectureRecord, Finding, Language } from "./types";

export const DUPLICATE_RULE = "duplicate-function";

/** The shortest body worth a note, in characters without spaces. */
const SMALLEST_BODY = 100;

/** What `praxiflow add resource` writes into every module on purpose (generators/express/resourceFiles.ts). */
const GENERATED_HELPERS: ReadonlySet<string> = new Set(["refusalOf"]);

/**
 * What `praxiflow add function` writes until its owner replaces it (generators/convex/generate.ts,
 * generators/supabase/functionFiles.ts), and the wiring every Supabase index.ts has.
 */
const GENERATED_STARTER = /Enter a label\.|Send an id\.|Expected 1 to 1000 characters\.|Expected true or false\.|\bloadPlatformConfig\(env\)/;

interface SourceFunction {
  name: string;
  /** Where it starts, in the file's text. */
  index: number;
  parameters: [start: number, end: number];
  body: [start: number, end: number];
}

/** The functions of a TypeScript or Go file, methods left out: declarations, and arrow functions kept in a const. */
function bracedFunctions(code: string, language: Language): SourceFunction[] {
  const functions: SourceFunction[] = [];
  const start = language === "go" ? /^func\s+(\w+)/gm : /\bfunction\s*\*?\s*([\w$]+)|\bconst\s+([\w$]+)\s*(?::[^=;]+)?=\s*(?:async\s+)?(?=[(<])/g;
  for (const match of code.matchAll(start)) {
    const parameters = code.indexOf("(", match.index + match[0].length);
    const signature = parameters === -1 ? -1 : closing(code, parameters);
    if (signature === -1) continue;
    let at = signature;
    const open = language === "go" ? /\{[ \t]*\n/.exec(code.slice(at)) : undefined;
    if (language === "go") {
      at = open ? at + open.index : -1;
    } else if (match[2]) {
      // An arrow function with a block; a call in parentheses is not one.
      const arrow = /^[^;{}()]*(?:\{[^{}]*\}[^;{}()]*)*=>\s*\{/.exec(code.slice(at));
      at = arrow ? at + arrow[0].length - 1 : -1;
    } else {
      // The first brace is the body, unless the return type has one of its own: `): { id: string } {`.
      while (at !== -1) {
        const brace = /^[^;{}]*\{/.exec(code.slice(at));
        if (!brace) {
          at = -1;
          break;
        }
        at += brace[0].length - 1;
        const end = closing(code, at);
        if (end === -1 || !/^\s*[{>|&[]/.test(code.slice(end))) break;
        at = end;
      }
    }
    const end = at === -1 ? -1 : closing(code, at);
    if (end !== -1) functions.push({ name: match[1] ?? match[2], index: match.index, parameters: [parameters, signature], body: [at + 1, end - 1] });
  }
  return functions;
}

/** The functions at the top level of a Python file. */
function pythonFunctions(code: string): SourceFunction[] {
  const functions: SourceFunction[] = [];
  for (const match of code.matchAll(/^(?:async\s+)?def\s+(\w+)\s*(?=\()/gm)) {
    const parameters = match.index + match[0].length;
    const signature = closing(code, parameters);
    const colon = signature === -1 ? -1 : code.indexOf(":\n", signature);
    if (colon === -1) continue;
    let end = colon + 2;
    for (const line of code.slice(end).split("\n")) {
      if (/^\S/.test(line)) break;
      end += line.length + 1;
    }
    functions.push({ name: match[1], index: match.index, parameters: [parameters, signature], body: [colon + 2, end] });
  }
  return functions;
}

/** A body without what a formatter decides: spaces, quotes, semicolons and trailing commas. */
const normalized = (body: string) => body.replace(/[\s;]+/g, "").replace(/['`]/g, '"').replace(/,(?=[)\]}])/g, "");

/** What defines a name at the top level of a file, or imports one from a file beside it. */
const OWN_NAMES: Readonly<Record<Language, RegExp[]>> = {
  typescript: [
    /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:const|let|var|function\*?|class)\s+([\w$]+)/gm,
    /^import\s+([^"';]*?)\s*from\s*["']\.\//gm,
  ],
  python: [/^(?:(?:async\s+)?def|class)\s+(\w+)/gm, /^(\w+)\s*(?::[^=\n]+)?=[^=]/gm, /^from\s+\.[\w.]*\s+import\s+(\([^)]*\)|[^\n]*)/gm],
  go: [/^(?:func|var|const|type)\s+(\w+)/gm],
};

function ownNames(text: string, language: Language): string[] {
  const names = OWN_NAMES[language].flatMap((pattern) => [...text.matchAll(pattern)]).flatMap((match) => match[1].match(/[\w$]+/g) ?? []);
  // Go also groups them: var ( errNotFound = ... ).
  const blocks = language === "go" ? [...text.matchAll(/^(?:var|const|type)\s*\(([\s\S]*?)^\)/gm)] : [];
  return [...names, ...blocks.flatMap((block) => [...block[1].matchAll(/^\t(\w+)/gm)].map((match) => match[1]))];
}

interface Copy {
  /** The module's name, or null in a shared layer. */
  module: string | null;
  path: string;
  line: number;
  name: string;
}

export function checkDuplicateFunctions(record: ArchitectureRecord, files: ReadonlyMap<string, string>): Finding[] {
  const modules = layerById(record, record.moduleRules.layer);
  if (!modules) return [];
  const importable = record.layers.filter((layer) => layer.id !== modules.id && layer.id !== "generated" && importAccess(modules, layer.id) === "full");
  // A Go package shares its names between its files.
  const packages = new Map<string, string[]>();
  if (record.language === "go") {
    for (const [path, contents] of files) {
      const folder = path.slice(0, path.lastIndexOf("/") + 1);
      if (path.endsWith(".go")) packages.set(folder, [...(packages.get(folder) ?? []), ...ownNames(maskSource(contents, "go").code, "go")]);
    }
  }
  const groups = new Map<string, Copy[]>();
  for (const path of [...files.keys()].sort()) {
    const relative = backendRelative(record, path);
    if (!relative || !matchesAnyGlob(relative, record.sources.include) || matchesAnyGlob(relative, [...record.sources.exclude, ...record.tests, "**/migrations/**"])) continue;
    const module = featureForPath(record, relative)?.name ?? null;
    if (!module && !importable.includes(layerForPath(record, relative)!)) continue;
    const { code, text } = maskSource(files.get(path) as string, record.language);
    const own = packages.get(path.slice(0, path.lastIndexOf("/") + 1)) ?? ownNames(text, record.language);
    for (const item of record.language === "python" ? pythonFunctions(code) : bracedFunctions(code, record.language)) {
      const body = normalized(text.slice(...item.body));
      if (body.length < SMALLEST_BODY || GENERATED_HELPERS.has(item.name) || GENERATED_STARTER.test(text.slice(...item.body))) continue;
      const words = new Set(code.slice(...item.body).match(/[\w$]+/g));
      if (own.some((name) => name !== item.name && words.has(name))) continue;
      const key = `${normalized(text.slice(...item.parameters))}${body}`;
      const copies = groups.get(key) ?? [];
      copies.push({ module, path, line: lineAt(code, item.index), name: item.name });
      groups.set(key, copies);
    }
  }
  const findings: Finding[] = [];
  for (const copies of groups.values()) {
    if (new Set(copies.map((copy) => copy.module)).size < 2) continue;
    const kept = copies.find((copy) => copy.module === null) ?? copies[0];
    const entry = record.moduleRules.publicEntry;
    const throughEntry = entry && record.moduleRules.publicFiles.includes(entry) ? ` through ${projectPath(record, `${record.moduleRules.root}/${kept.module}/${entry}`)}` : "";
    const shared = importable.map((layer) => layer.id).filter((id) => id !== "config" && id !== "schema").join(" or ");
    for (const copy of copies) {
      if (copy.module === kept.module) continue;
      findings.push({
        file: copy.path,
        line: copy.line,
        rule: DUPLICATE_RULE,
        severity: "info",
        message: `${copy.name} in ${copy.path} looks like a copy of ${kept.name} in ${kept.path}:${kept.line}.`,
        fix: kept.module === null
          ? `Keep one: export ${kept.name} from ${kept.path} and import it here.`
          : modules.mayImport.includes(`${modules.id}:public`)
            ? `Keep one: export ${kept.name}${throughEntry} and import it here, or move it to a layer every module may import (${shared}).`
            : `Keep one: move ${kept.name} to a layer both may import (${shared}) and import it from there.`,
      });
    }
  }
  return findings;
}
