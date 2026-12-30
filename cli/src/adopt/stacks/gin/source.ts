import path from "node:path";

/*
 * Reads Go for an adoption: tokens and brackets, with the semicolons Go adds
 * at the end of a line, and what a file declares. The package has no Go parser
 * at run time. What this cannot read it leaves out; it never fails.
 */

/** A token, or what is between two brackets. */
export interface Node {
  kind: "name" | "number" | "text" | "op" | "(" | "[" | "{";
  value: string;
  items: Node[];
  start: number;
  end: number;
  line: number;
}

const CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const OPERATORS = /<<=|>>=|&\^=|\.\.\.|:=|&&|\|\||<-|\+\+|--|==|!=|<=|>=|<<|>>|&\^|[-+*/%&|^]=|[^\s\w]/y;
const NUMBER = /0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.[\d_]*)?(?:[eE][+-]?\d+)?i?|\.\d[\d_]*(?:[eE][+-]?\d+)?/y;
const NAME = /[\p{L}_][\p{L}\p{N}_]*/uy;
/** Go puts a semicolon after these at the end of a line; after other words a line goes on. */
const GOES_ON = /^(?:func|var|const|type|struct|interface|map|chan|if|else|for|range|switch|select|case|default|go|defer|package|import|goto)$/;

export const isName = (node: Node | undefined, value?: string): boolean => node?.kind === "name" && (value === undefined || node.value === value);
export const isOp = (node: Node | undefined, value: string): boolean => node?.kind === "op" && node.value === value;
export const isGroup = (node: Node | undefined, kind?: "(" | "[" | "{"): boolean => node !== undefined && (kind === undefined ? node.kind in CLOSE : node.kind === kind);

const unquoted = (text: string) => text.replace(/\\(?:u\{?([0-9a-fA-F]{4})\}?|(["'\\ntr]))/g, (_all, code: string | undefined, plain: string) =>
  (code ? String.fromCodePoint(Number.parseInt(code, 16)) : { n: "\n", t: "\t", r: "\r" }[plain] ?? plain));

export function parseGo(source: string): Node[] {
  let at = 0;
  let line = 1;
  const move = (to: number) => {
    for (; at < to; at += 1) if (source[at] === "\n") line += 1;
  };
  const token = (kind: Node["kind"], value: string, end: number): Node => {
    const node: Node = { kind, value, items: [], start: at, end, line };
    move(end);
    return node;
  };
  const nodes = (close?: string): Node[] => {
    const items: Node[] = [];
    const endOfLine = () => {
      const last = items[items.length - 1];
      if (!last || (last.kind === "op" && !/^(\+\+|--)$/.test(last.value)) || (last.kind === "name" && GOES_ON.test(last.value))) return;
      items.push({ kind: "op", value: ";", items: [], start: at, end: at, line });
    };
    while (at < source.length) {
      const character = source[at];
      if (character === "\n") {
        endOfLine();
        move(at + 1);
      } else if (/\s/.test(character)) move(at + 1);
      else if (source.startsWith("//", at)) move(source.indexOf("\n", at) < 0 ? source.length : source.indexOf("\n", at));
      else if (source.startsWith("/*", at)) {
        const end = source.indexOf("*/", at + 2) < 0 ? source.length : source.indexOf("*/", at + 2) + 2;
        if (source.slice(at, end).includes("\n")) endOfLine();
        move(end);
      } else if (character === close) {
        move(at + 1);
        return items;
      } else if (character in CLOSE) {
        const group: Node = { kind: character as "(" | "[" | "{", value: "", items: [], start: at, end: at, line };
        move(at + 1);
        group.items = nodes(CLOSE[character]);
        group.end = at;
        items.push(group);
      } else if (character === "`") {
        const end = source.indexOf("`", at + 1) < 0 ? source.length : source.indexOf("`", at + 1);
        items.push(token("text", source.slice(at + 1, end), Math.min(end + 1, source.length)));
      } else if (character === '"' || character === "'") {
        let end = at + 1;
        while (end < source.length && source[end] !== character && source[end] !== "\n") end += source[end] === "\\" ? 2 : 1;
        items.push(token("text", unquoted(source.slice(at + 1, end)), Math.min(end + 1, source.length)));
      } else {
        const found = [NUMBER, NAME].map((pattern) => {
          pattern.lastIndex = at;
          return pattern.exec(source)?.[0];
        });
        if (found[0] !== undefined) items.push(token("number", found[0].replace(/_/g, ""), at + found[0].length));
        else if (found[1] !== undefined) items.push(token("name", found[1], at + found[1].length));
        else {
          OPERATORS.lastIndex = at;
          const value = OPERATORS.exec(source)?.[0] ?? character;
          items.push(token("op", value, at + value.length));
        }
      }
    }
    endOfLine();
    return items;
  };
  return nodes();
}

/** The parts between these operators, without empty ones. */
export function split(items: readonly Node[], operator: string): Node[][] {
  const parts: Node[][] = [[]];
  for (const item of items) {
    if (isOp(item, operator)) parts.push([]);
    else parts[parts.length - 1].push(item);
  }
  return parts.filter((part) => part.length > 0);
}

/** The statements of a block, or the entries of const ( ... ). */
export const statements = (items: readonly Node[]): Node[][] => split(items, ";");
/** The arguments of a call, or the elements of a literal: the semicolon Go adds before a bracket on its own line is no part of them. */
export const listed = (items: readonly Node[]): Node[][] => split(items, ",").map((part) => part.filter((item) => !isOp(item, ";"))).filter((part) => part.length > 0);

/* ------------------------------------------------------- what a file declares */

export interface GoFunction {
  name: string;
  /** (s *Server): its name there and its type. */
  receiver?: { name: string; type: string };
  parameters: Array<{ name: string; type: string }>;
  /** The result types as text. */
  results: string;
  /** Everything after "func" and the receiver: name, parameters, results and body. */
  items: Node[];
  body: Node[];
  line: number;
}

export interface GoType {
  name: string;
  /** The fields of a struct; undefined for another type. */
  fields?: Array<{ name: string; type: string; tag?: string; line: number }>;
  items: Node[];
  line: number;
}

export interface GoValue {
  names: string[];
  /** What it is set to; empty for var x T, and for a constant that repeats the one above. */
  items: Node[];
  /** The whole declaration. */
  all: Node[];
  line: number;
}

export interface GoFile {
  file: string;
  /** Its folder, which is its package. */
  folder: string;
  package: string;
  /** Name in this file to import path. */
  imports: Map<string, string>;
  functions: GoFunction[];
  types: GoType[];
  values: GoValue[];
  /** The build constraint of the file, such as demo or !windows. */
  tags?: string;
  source: string;
}

/** Types and other code as text, whatever its layout: close to what gofmt writes. */
export function plain(items: readonly Node[]): string {
  let text = "";
  items.forEach((node, index) => {
    const [before, two] = [items[index - 1], items[index - 2]];
    // A sign, a dereference or an address, not an operator between two values.
    const unary = (at: Node | undefined, previous: Node | undefined) => at?.kind === "op" && /^([-+!*&^]|<-)$/.test(at.value) && (previous === undefined || previous.kind === "op" || (isName(previous) && GOES_ON.test(previous.value)) || isGroup(previous, "["));
    const close = before === undefined || isOp(node, ",") || isOp(node, ";") || isOp(node, ".") || isOp(before, ".") || unary(before, two)
      || ((node.kind === "(" || node.kind === "[" || node.kind === "{") && (isName(before) ? !/^(return|range|case|if|for|switch)$/.test(before.value) : isGroup(before)))
      || (isGroup(before, "[") && (isName(node) || unary(node, before)));
    text += `${close ? "" : " "}${isGroup(node) ? `${node.kind}${plain(node.items)}${CLOSE[node.kind]}` : node.kind === "text" ? JSON.stringify(node.value) : node.value}`;
  });
  return text;
}

function parametersOf(list: Node): GoFunction["parameters"] {
  const parts = listed(list.items);
  // (a, b int): a name alone takes the type after it. (int, string): types alone.
  const named = parts.some((part) => part.length > 1 && isName(part[0]) && !isOp(part[1], "."));
  if (!named) return parts.map((part) => ({ name: "", type: plain(part) }));
  let type = "";
  return parts.reverse().map((part) => {
    if (part.length > 1) type = plain(part.slice(1));
    return { name: part[0].value, type };
  }).reverse();
}

export function fieldsOf(body: Node): NonNullable<GoType["fields"]> {
  return statements(body.items).flatMap((entry) => {
    const last = entry[entry.length - 1];
    const tag = last?.kind === "text" && entry.length > 1 ? last.value : undefined;
    const rest = tag === undefined ? entry : entry.slice(0, -1);
    const names: Node[] = [];
    let index = 0;
    while (isName(rest[index]) && (isOp(rest[index + 1], ",") || (names.length > 0 || rest.length > 1))) {
      names.push(rest[index]);
      if (!isOp(rest[index + 1], ",")) break;
      index += 2;
    }
    // An embedded type goes by its own name.
    const embedded = rest.length === 1 || isOp(rest[0], "*") || isOp(rest[1], ".");
    if (embedded) return [{ name: [...rest].reverse().find((item) => isName(item))?.value ?? "", type: plain(rest), tag, line: entry[0].line }];
    return names.map((name) => ({ name: name.value, type: plain(rest.slice(index + 1)), tag, line: name.line }));
  });
}

export function readGo(file: string, source: string): GoFile {
  const result: GoFile = { file, folder: path.posix.dirname(file) === "." ? "" : path.posix.dirname(file), package: "", imports: new Map(), functions: [], types: [], values: [], source, tags: /^\/\/go:build (.+)$/m.exec(source.slice(0, 2000))?.[1].trim() };
  for (const items of statements(parseGo(source))) {
    const [first, second] = items;
    const entries = () => (isGroup(second, "(") ? statements(second.items) : [items.slice(1)]);
    if (isName(first, "package")) result.package = second?.value ?? "";
    else if (isName(first, "import")) {
      for (const entry of entries()) {
        const target = entry[entry.length - 1];
        if (target?.kind !== "text") continue;
        result.imports.set(entry.length > 1 ? entry[0].value : packageName(target.value), target.value);
      }
    } else if (isName(first, "func")) {
      const receiver = isGroup(second, "(") ? parametersOf(second)[0] : undefined;
      const rest = items.slice(receiver ? 2 : 1);
      const list = rest.findIndex((item) => isGroup(item, "("));
      const body = rest[rest.length - 1];
      if (!isName(rest[0]) || list < 0) continue;
      result.functions.push({
        name: rest[0].value,
        ...(receiver ? { receiver: { name: receiver.name, type: receiver.type.replace(/^\*/, "").replace(/ ?\[.*$/, "") } } : {}),
        parameters: parametersOf(rest[list]),
        results: plain(rest.slice(list + 1, isGroup(body, "{") ? -1 : undefined)),
        items: rest,
        body: isGroup(body, "{") ? body.items : [],
        line: first.line,
      });
    } else if (isName(first, "type")) {
      for (const entry of entries()) {
        const struct = entry.findIndex((item, index) => isName(item, "struct") && isGroup(entry[index + 1], "{"));
        if (isName(entry[0])) result.types.push({ name: entry[0].value, ...(struct > 0 && struct === entry.length - 2 ? { fields: fieldsOf(entry[struct + 1]) } : {}), items: entry, line: entry[0].line });
      }
    } else if (isName(first, "const") || isName(first, "var")) {
      for (const entry of entries()) {
        const equals = entry.findIndex((item) => isOp(item, "="));
        const left = equals < 0 ? entry : entry.slice(0, equals);
        const names = listed(left).map((part) => part[0]).filter((item) => isName(item)).map((item) => item.value);
        if (names.length) result.values.push({ names, items: equals < 0 ? [] : entry.slice(equals + 1), all: entry, line: entry[0].line });
      }
    }
  }
  return result;
}

/** The name a package has when an import gives it none: gin for github.com/gin-gonic/gin, pgx for .../pgx/v5. */
export function packageName(importPath: string): string {
  const parts = importPath.split("/");
  const last = parts[parts.length - 1];
  const name = /^v\d+$/.test(last) && parts.length > 1 ? parts[parts.length - 2] : last;
  return name.replace(/\.v\d+$/, "").replace(/^go-|-go$/g, "").replace(/-/g, "_");
}

/* --------------------------------------------------------------- a project */

export const isGoCode = (file: string): boolean => file.endsWith(".go") && !file.endsWith("_test.go") && !/(^|\/)(vendor|testdata|node_modules)\//.test(file);

/** Its files as declarations, with where each import of its own leads. */
export class GoProject {
  readonly files: GoFile[];
  private readonly folders = new Map<string, GoFile[]>();

  constructor(sources: ReadonlyMap<string, string>, readonly module: string) {
    this.files = [...sources].filter(([file]) => isGoCode(file)).map(([file, text]) => readGo(file, text));
    for (const item of this.files) this.folders.set(item.folder, [...(this.folders.get(item.folder) ?? []), item]);
    // A package of the project may have another name than its folder.
    for (const item of this.files) for (const [name, target] of [...item.imports]) {
      const own = this.package(this.folderOf(target) ?? "-")[0]?.package;
      if (own && own !== name && name === packageName(target)) {
        item.imports.delete(name);
        item.imports.set(own, target);
      }
    }
  }

  package(folder: string): readonly GoFile[] {
    return this.folders.get(folder) ?? [];
  }

  /** The folder an import path of this module stands for; undefined for another module's. */
  folderOf(importPath: string | undefined): string | undefined {
    if (importPath === undefined) return undefined;
    if (importPath === this.module) return "";
    return importPath.startsWith(`${this.module}/`) ? importPath.slice(this.module.length + 1) : undefined;
  }

  /** How many imports lead from a package to the nearest one like this; undefined when none does. */
  distance(folder: string, like: (folder: string) => boolean): number | undefined {
    const seen = new Set([folder]);
    let level = [folder];
    for (let far = 0; level.length; far += 1) {
      if (level.some(like)) return far;
      level = level.flatMap((item) => this.package(item).flatMap((file) => [...file.imports.values()].flatMap((target) => this.folderOf(target) ?? []))).filter((item) => !seen.has(item) && seen.add(item));
    }
    return undefined;
  }

  /** The folders a package needs, itself included. */
  reach(folder: string): Set<string> {
    const found = new Set<string>();
    const open = [folder];
    while (open.length) {
      const next = open.pop()!;
      if (found.has(next)) continue;
      found.add(next);
      for (const file of this.package(next)) for (const target of file.imports.values()) {
        const inside = this.folderOf(target);
        if (inside !== undefined) open.push(inside);
      }
    }
    return found;
  }
}

/** The code names this variable: os.Getenv("PORT"), or the tag env:"PORT,required". */
export const names = (source: string, variable: string): boolean => new RegExp(`"${variable}[",]`).test(source);

/** The module path in go.mod. */
export const moduleOf = (goMod: string | undefined): string => /^module\s+"?([^\s"]+)/m.exec(goMod ?? "")?.[1] ?? "";

/** The modules go.mod asks for itself: module to version. Those another one brings (// indirect) are apart. */
export function requirements(goMod: string | undefined): { direct: Map<string, string>; indirect: Map<string, string> } {
  const result = { direct: new Map<string, string>(), indirect: new Map<string, string>() };
  const text = goMod ?? "";
  const entry = /^\s*(?:require\s+)?([\w.~-]+\.[\w.~-]+\/\S+|[\w-]+\.[\w.-]+)\s+(v\d\S*)\s*(\/\/\s*indirect.*)?/;
  let block = false;
  for (const line of text.split("\n")) {
    if (/^\s*require\s*\(/.test(line)) block = true;
    else if (block && /^\s*\)/.test(line)) block = false;
    else if (block || /^\s*require\s/.test(line)) {
      const found = entry.exec(line);
      if (found) (found[3] ? result.indirect : result.direct).set(found[1], found[2]);
    }
  }
  return result;
}
