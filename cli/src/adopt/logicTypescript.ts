import { Atom, CodeUnit, Fact, Name, newUnit } from "./logic";

/*
 * Reads TypeScript for the comparison in logic.ts: which functions a file has,
 * and what each one decides, calculates, says, asks the database and calls.
 * It reads tokens and brackets, not a full syntax tree, because the package
 * has no parser at run time. What it cannot read it leaves out; it never fails.
 */

/** A token, or what is between two brackets. A template literal is brackets too: `value` is its text, `items` its expressions. */
export interface Node {
  kind: "name" | "number" | "text" | "op" | "(" | "[" | "{" | "`";
  value: string;
  items: Node[];
  start: number;
  end: number;
  line: number;
}

const CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const OPERATORS = /\.\.\.|===|!==|\*\*=|<<=|&&=|\|\|=|\?\?=|=>|==|!=|<=|>=|&&|\|\||\?\?|\?\.(?!\d)|\+\+|--|[-+*/%&|^]=|\*\*|<<|[^\s\w]/y;
/** Words after which a value starts, so a slash there opens a regular expression. */
const WORDS = new Set("if else for while do switch case default break continue return throw try catch finally const let var function class extends implements new await async yield typeof void delete in of instanceof export import static get set as satisfies public private protected readonly override abstract declare".split(" "));
const CONTROL = new Set(["if", "for", "while", "switch", "catch", "with", "return", "await", "typeof", "function", "super", "throw", "new"]);

export const isName = (node: Node | undefined, value?: string): boolean => node?.kind === "name" && (value === undefined || node.value === value);
export const isOp = (node: Node | undefined, value: string): boolean => node?.kind === "op" && node.value === value;
export const isGroup = (node: Node | undefined, kind?: "(" | "[" | "{" | "`"): boolean => node !== undefined && (kind === undefined ? /[([{`]/.test(node.kind) : node.kind === kind);
/** Something a value ends with, so what follows is an operator or a new statement. */
const isValue = (node: Node | undefined): boolean => node !== undefined && node.kind !== "op" && !(node.kind === "name" && WORDS.has(node.value));

/* --------------------------------------------------- tokens and brackets */

export function parse(source: string): Node[] {
  let at = 0;
  let line = 1;
  const move = (to: number) => {
    for (; at < to; at += 1) if (source[at] === "\n") line += 1;
  };
  const text = (quote: string): Node => {
    const [start, from] = [at, line];
    let end = at + 1;
    while (end < source.length && source[end] !== quote && source[end] !== "\n") end += source[end] === "\\" ? 2 : 1;
    move(Math.min(end + 1, source.length));
    return { kind: "text", value: source.slice(start + 1, end).replace(/\\(["'`])/g, "$1"), items: [], start, end: at, line: from };
  };
  const template = (): Node => {
    const group: Node = { kind: "`", value: "", items: [], start: at, end: at, line };
    move(at + 1);
    while (at < source.length && source[at] !== "`") {
      if (source[at] === "\\") {
        group.value += source.slice(at, at + 2);
        move(at + 2);
      } else if (source.startsWith("${", at)) {
        const start = at;
        const from = line;
        move(at + 2);
        group.value += "${…}";
        group.items.push({ kind: "(", value: "", items: nodes("}"), start, end: at, line: from });
      } else {
        group.value += source[at];
        move(at + 1);
      }
    }
    move(at + 1);
    group.end = at;
    return group;
  };
  const expression = (): Node => {
    const start = at;
    let end = at + 1;
    for (let set = false; end < source.length && source[end] !== "\n" && (set || source[end] !== "/"); end += 1) {
      if (source[end] === "\\") end += 1;
      else if (source[end] === "[") set = true;
      else if (source[end] === "]") set = false;
    }
    end += 1;
    while (/[a-z]/.test(source[end] ?? "")) end += 1;
    move(Math.min(end, source.length));
    return { kind: "text", value: source.slice(start, end), items: [], start, end: at, line };
  };
  const nodes = (close?: string): Node[] => {
    const items: Node[] = [];
    while (at < source.length) {
      const character = source[at];
      if (/\s/.test(character)) move(at + 1);
      else if (source.startsWith("//", at)) move((source.indexOf("\n", at) + 1 || source.length + 1) - 1);
      else if (source.startsWith("/*", at)) move((source.indexOf("*/", at + 2) + 1 || source.length - 1) + 1);
      else if (character === close) {
        move(at + 1);
        return items;
      } else if (character in CLOSE) {
        const group: Node = { kind: character as "(" | "[" | "{", value: "", items: [], start: at, end: at, line };
        move(at + 1);
        group.items = nodes(CLOSE[character]);
        group.end = at;
        items.push(group);
      } else if (character === "`") items.push(template());
      else if (character === '"' || character === "'") items.push(text(character));
      else if (character === "/" && !isValue(items[items.length - 1]) && !isOp(items[items.length - 2], ".")) items.push(expression());
      else {
        const word = /[A-Za-z_$#\u00a1-\uffff][\w$\u00a1-\uffff]*|\d[\w.]*|\.\d[\w]*/y;
        word.lastIndex = at;
        OPERATORS.lastIndex = at;
        const found = word.exec(source)?.[0];
        const value = found ?? OPERATORS.exec(source)?.[0] ?? character;
        items.push({ kind: found === undefined ? "op" : /^[.\d]/.test(found) ? "number" : "name", value: /^\d/.test(value) ? value.replace(/_/g, "") : value, items: [], start: at, end: at + value.length, line });
        move(at + value.length);
      }
    }
    return items;
  };
  return nodes();
}

/* ------------------------------------------------------------------ types */

/** The index after the type that starts at `at`, or -1 when there is none. */
function afterType(items: readonly Node[], at: number): number {
  let index = at;
  while (isOp(items[index], "|") || isOp(items[index], "&") || isOp(items[index], "-") || (["keyof", "typeof", "readonly", "unique", "infer", "asserts", "new", "abstract"].some((word) => isName(items[index], word)) && items[index + 1] && (items[index + 1].kind !== "op"))) index += 1;
  const first = items[index];
  if (isOp(first, "<")) return afterType(items, afterArguments(items, index));
  if (!first || first.kind === "op") return -1;
  index += isName(first, "import") && isGroup(items[index + 1], "(") ? 2 : 1;
  for (;;) {
    const next = items[index];
    if (isOp(next, ".") && isName(items[index + 1])) index += 2;
    else if (isGroup(next, "[") && next.line === items[index - 1].line) index += 1;
    else if (isOp(next, "<") && afterArguments(items, index) > 0) index = afterArguments(items, index);
    else break;
  }
  const next = items[index];
  if (isOp(next, "|") || isOp(next, "&") || (isOp(next, "=>") && isGroup(first, "(")) || isName(next, "is")) return afterType(items, index + 1);
  if (isName(next, "extends")) {
    const limit = afterType(items, index + 1);
    if (!isOp(items[limit], "?")) return limit;
    const yes = afterType(items, limit + 1);
    return isOp(items[yes], ":") ? afterType(items, yes + 1) : -1;
  }
  return index;
}

/** The index after the type arguments or parameters that start with the "<" at `at`, or -1 when it is a comparison. */
function afterArguments(items: readonly Node[], at: number): number {
  for (let index = at + 1; ;) {
    if (isName(items[index], "const")) index += 1;
    index = afterType(items, index);
    if (index > 0 && isOp(items[index], "=")) index = afterType(items, index + 1);
    if (index < 0) return -1;
    if (isOp(items[index], ">")) return index + 1;
    if (!isOp(items[index], ",")) return -1;
    index += 1;
    if (isOp(items[index], ">")) return index + 1;
  }
}

const MODIFIER = /^(public|private|protected|readonly|override|declare|abstract|static|accessor)$/;

/** Parameters or class members without their types and modifiers. */
function withoutAnnotations(items: readonly Node[], inClass: boolean): Node[] {
  const result: Node[] = [];
  let start = true;
  for (let index = 0; index < items.length; index += 1) {
    const node = items[index];
    const next = items[index + 1];
    if (start && isName(node) && MODIFIER.test(node.value) && next && next.kind !== "op" && !isGroup(next, "(")) continue;
    result.push(node);
    const mark = start && (isOp(next, "?") || isOp(next, "!")) ? 1 : 0;
    if (start && (node.kind !== "op") && isOp(items[index + 1 + mark], ":")) {
      const after = afterType(items, index + 2 + mark);
      if (after > 0) index = after - 1;
    }
    const following = items[index + 1];
    start = isOp(node, ",") || isOp(node, "...") || (inClass && (isOp(node, ";") || isGroup(node, "{") || (following !== undefined && following.line > node.line && node.kind !== "op")));
  }
  return result;
}

/** The items without TypeScript's types, so that what is left is the code that runs. */
export function withoutTypes(items: readonly Node[], inClass = false): Node[] {
  const source = inClass ? withoutAnnotations(items, true) : items;
  const result: Node[] = [];
  let classBody = false;
  for (let index = 0; index < source.length; index += 1) {
    const node = source[index];
    const before = result[result.length - 1];
    const next = source[index + 1];
    const starts = before === undefined || isOp(before, ";") || isGroup(before, "{") || isName(before, "export") || isName(before, "declare") || before.line < node.line;
    if (isName(node, "interface") && starts && isName(next)) {
      while (index < source.length && !isGroup(source[index], "{")) index += 1;
    } else if (isName(node, "type") && starts && isName(next)) {
      const parameters = isOp(source[index + 2], "<") ? afterArguments(source, index + 2) : index + 2;
      const after = isOp(source[parameters], "=") ? afterType(source, parameters + 1) : -1;
      if (after > 0) index = after - 1;
    } else if ((isName(node, "as") || isName(node, "satisfies")) && isValue(before) && next && next.kind !== "op") {
      index = Math.max(index, afterType(source, index + 1) - 1);
    } else if (isOp(node, "!") && isValue(before) && before.line === node.line) {
      // A non-null assertion.
    } else if (isOp(node, "<") && (!isValue(before) || isName(before))) {
      const after = afterArguments(source, index);
      if (after > 0 && (!isValue(before) || isGroup(source[after]))) index = after - 1;
      else result.push(node);
    } else if (isName(node, "implements") && classBody) {
      while (index + 1 < source.length && !isGroup(source[index + 1], "{")) index += 1;
    } else if (isGroup(node, "(")) {
      const typed = isOp(next, ":") ? afterType(source, index + 2) : -1;
      const parameters = isOp(next, "=>")
        || (typed > 0 && (isOp(source[typed], "=>") || isGroup(source[typed], "{") || (isOp(source[typed], ";") && (inClass || isName(result[result.length - 2], "function")))))
        || (isGroup(next, "{") && isName(before) && (!CONTROL.has(before.value) || before.value === "function" || before.value === "catch"));
      result.push({ ...node, items: withoutTypes(parameters ? withoutAnnotations(node.items, false) : node.items) });
      if (parameters && typed > 0) index = typed - 1;
    } else if (isGroup(node)) {
      result.push({ ...node, items: withoutTypes(node.items, classBody && node.kind === "{") });
      if (node.kind === "{") classBody = false;
    } else {
      if (isName(node, "class") && !isOp(before, ".")) classBody = true;
      result.push(node);
      if (isName(node) && /^(const|let|var)$/.test(node.value) && next) {
        const mark = isOp(source[index + 2], "!") ? 1 : 0;
        const after = isOp(source[index + 2 + mark], ":") ? afterType(source, index + 3 + mark) : -1;
        if (after > 0) {
          result.push(...withoutTypes([next]));
          index = after - 1;
        }
      }
    }
  }
  return result;
}

/* -------------------------------------------------------------- functions */

/** Calls that register a handler for a path. */
const ROUTE = /^(get|post|put|patch|delete|options|head|all|use)$/;
/** Methods of a database client that name what is asked of a table. */
const QUERY = /^(find\w+|create\w*|update\w*|delete\w*|upsert|count|aggregate|groupBy)$/;
/** The parts of a query whose fields decide what is read or written. */
const QUERY_PART = /^(where|select|include|omit|data|orderBy|create|update|by|_sum|_count|distinct)$/;
const COMPARES = /^(===|!==|==|!=|<|>|<=|>=|instanceof|in)$/;
const CALCULATES = /^([-+*/%&|^~]|\*\*|<<|[-+*/%]=|\*\*=)$/;
const JOINS = /^(&&|\|\||\?\?)$/;
/** Functions that are there without an import. */
const GLOBAL = /^([A-Z]\w*|parse(Int|Float)|is(NaN|Finite)|fetch|structuredClone|(en|de)codeURI(Component)?|(set|clear)(Timeout|Interval|Immediate)|queueMicrotask)$/;
const PLAIN = /^(true|false|null|undefined)$/;

/** A new statement without a semicolon before it. */
export const breaks = (before: Node | undefined, node: Node): boolean =>
  before !== undefined && node.line > before.line && isValue(before) && (node.kind === "name" ? !/^(in|instanceof)$/.test(node.value) : node.kind === "{");

function endOfValue(items: readonly Node[], from: number): number {
  let index = from;
  while (index < items.length && !isOp(items[index], ",") && !isOp(items[index], ";") && !(index > from && breaks(items[index - 1], items[index]))) index += 1;
  return index;
}

/** The code as text that formatting does not change. */
function normal(items: readonly Node[]): string {
  return items.map((node, index) => {
    if (isGroup(node, "`")) return JSON.stringify(node.value) + node.items.map((item) => normal([item])).join("");
    if (isGroup(node)) {
      if (node.kind === "(" && isOp(items[index + 1], "=>") && node.items.length === 1 && isName(node.items[0])) return node.items[0].value;
      const last = node.items[node.items.length - 1];
      return `${node.kind}${normal(isOp(last, ",") ? node.items.slice(0, -1) : node.items)}${CLOSE[node.kind]}`;
    }
    if (node.kind === "text") return isOp(items[index + 1], ":") ? node.value : JSON.stringify(node.value);
    return isOp(node, ";") ? "" : node.value;
  }).filter(Boolean).join(" ");
}

interface Operand {
  name?: Name;
  literal?: Node;
  /** Brackets around more than one value. */
  inside?: Node;
}

/** A text as it reads, however it was written: without escapes, and with a long one on one line. */
const written = (text: string) => text
  .replace(/\\u\{?([0-9a-fA-F]{4,6})\}?/g, (_all, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
  .replace(/(?:\\[nrt]|\s)+/g, " ")
  .trim();

/** Reads one file. */
export function readTypescript(file: string, source: string): CodeUnit[] {
  const units: CodeUnit[] = [];
  const own = newUnit({ kind: "file", name: "", label: "the code outside its functions", file, line: 1 });
  const imports = new Map<string, string>();
  const shown = (items: readonly Node[], from: Node, to: Node): Pick<Fact, "text" | "shown"> => {
    const nodes = items.slice(items.indexOf(from), items.indexOf(to) + 1);
    return { text: normal(nodes), shown: source.slice(from.start, to.end).replace(/\s+/g, " ") };
  };
  const add = (unit: CodeUnit, fact: Omit<Fact, "file">) => unit.facts.push({ ...fact, file });

  const open = (parent: CodeUnit, given: Pick<CodeUnit, "kind" | "name" | "label" | "line" | "member">, body: readonly Node[]): CodeUnit => {
    const unit = newUnit({ ...given, file, ...(parent.kind === "file" ? {} : { parent }) });
    unit.body = normal(body);
    unit.imports = imports;
    units.push(unit);
    return unit;
  };

  /** A function that starts at `at`: its parameters, its body and the index after it. */
  const functionAt = (items: readonly Node[], at: number): { name?: Node; parameters?: Node; body: Node[]; end: number } | undefined => {
    let index = at;
    if (isName(items[index], "async") && !isOp(items[index + 1], "=>")) index += 1;
    if (isName(items[index], "function")) {
      index += 1;
      if (isOp(items[index], "*")) index += 1;
      const name = isName(items[index]) ? items[index] : undefined;
      if (name) index += 1;
      const [parameters, body] = [items[index], items[index + 1]];
      return isGroup(parameters, "(") && isGroup(body, "{") ? { name, parameters, body: body.items, end: index + 2 } : undefined;
    }
    const parameters = items[index];
    if (isOp(items[index + 1], "=>") && (isGroup(parameters, "(") || isName(parameters))) {
      const body = items[index + 2];
      const block = isGroup(body, "{");
      const end = block ? index + 3 : endOfValue(items, index + 2);
      return { parameters: isGroup(parameters) ? parameters : undefined, body: block ? body.items : items.slice(index + 2, end), end };
    }
    const name = isOp(parameters, "*") ? items[index + 1] : parameters;
    const list = name === parameters ? index + 1 : index + 2;
    if (name && (name.kind === "name" || name.kind === "text" || name.kind === "[") && !(name.kind === "name" && CONTROL.has(name.value)) && isGroup(items[list], "(") && isGroup(items[list + 1], "{") && !isOp(items[at - 1], ".") && !isName(items[at - 1], "new")) {
      return { name: name.kind === "[" ? undefined : name, parameters: items[list], body: items[list + 1].items, end: list + 2 };
    }
    return undefined;
  };

  interface Place {
    /** The key or call the code is the value of. */
    context?: string;
    /** The part of a query it is in: "" for the whole of it. */
    query?: string;
    /** The table that query is about. */
    table?: string;
    /** The value decides which way the code goes. */
    test?: boolean;
    /** An argument of a call, so a function may be given by its name. */
    passed?: boolean;
    /** The number that is given beside a text: a status and its message. */
    number?: string;
  }

  /** The name a value is given: const name = ..., name: ..., this.name = ... */
  const givenName = (items: readonly Node[], at: number): Node | undefined => {
    const name = items[at - 2];
    return (isOp(items[at - 1], "=") || isOp(items[at - 1], ":")) && (name?.kind === "name" || name?.kind === "text") ? name : undefined;
  };

  /** What an if does leaves the function or the loop, always and not only after another condition. */
  const stops = (items: readonly Node[], at: number): boolean => {
    const body = isGroup(items[at], "{") ? items[at].items : items.slice(at, at + 1);
    return body.some((item, index) => isName(item) && /^(return|throw|continue|break)$/.test(item.value) && !isName(body[index - 1], "else") && !(isGroup(body[index - 1], "(") && isName(body[index - 2], "if")));
  };

  /** Reads code: statements and expressions. */
  const read = (unit: CodeUnit, items: readonly Node[], place: Place = {}): void => {
    let run: Array<Operand | Node> = [];
    let first: Node | undefined;
    let last: Node | undefined;
    let joined: string | undefined;
    let left: string | undefined;
    let returned = false;
    let labelled = false;
    let awaited = false;

    /** Ends an expression: what it was becomes a fact. */
    const flush = (test = false, join?: string): void => {
      const [parts, from, to] = [run, first, last];
      const joins = [joined, join].filter((item): item is string => item !== undefined);
      run = [];
      first = last = undefined;
      joined = join;
      if (!from || !to || parts.length === 0) return;
      const operators = parts.filter((part): part is Node => "kind" in part).map((part) => part.value);
      const atom = (): Atom[] => parts.map((part) => ("kind" in part ? { op: part.value }
        : part.name ? { name: part.name }
          : part.literal ? { literal: part.literal.kind === "number" ? part.literal.value : JSON.stringify(part.literal.value) }
            : { op: "(…)" }));
      const literals = parts.flatMap((part) => ("literal" in part && part.literal ? [part.literal] : []));
      const compares = operators.some((operator) => COMPARES.test(operator)) || (operators[0] === "!" && operators[1] !== "!");
      const single = parts.length === 1 && !("kind" in parts[0]) ? (parts[0] as Operand) : undefined;
      if (labelled || compares || ((test || place.test) && !(single && (single.inside || single.literal)))) {
        const word = single?.name && !single.name.call && PLAIN.test(single.name.text);
        const code = shown(items, from, to);
        if (labelled) for (const part of ["text", "shown"] as const) code[part] = `case ${code[part]}`;
        if (!word) add(unit, { kind: "condition", ...code, line: from.line, atoms: [...(labelled ? [{ op: "case" }] : []), ...atom()], joins });
        for (const literal of literals) unit.literals.add(written(literal.value));
        return;
      }
      if (operators.some((operator) => CALCULATES.test(operator)) && parts.length > 2 && !literals.some((literal) => literal.kind !== "number")) {
        add(unit, { kind: "calculation", ...shown(items, from, to), line: from.line, atoms: atom() });
        for (const literal of literals) unit.literals.add(written(literal.value));
        return;
      }
      for (const literal of literals) {
        const negative = operators[0] === "-" && parts.length === 2;
        const context = parts.length <= 2 ? place.context ?? left : undefined;
        const value = literal.kind === "number" ? `${negative ? "-" : ""}${literal.value}` : written(literal.value);
        if (literal.kind === "number") add(unit, { kind: "number", text: value, line: literal.line, context, joins });
        else if (value) add(unit, { kind: "text", text: value, line: literal.line, context, joins, number: place.number });
        unit.literals.add(value);
      }
      if (returned && single?.name && !single.name.call && PLAIN.test(single.name.text)) add(unit, { kind: "result", text: `return ${single.name.text}`, line: from.line });
    };
    const push = (part: Operand | Node, from: Node, to: Node) => {
      run.push(part);
      first ??= from;
      last = to;
    };

    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      const before = items[index - 1];
      if (breaks(before, node)) {
        flush();
        returned = labelled = awaited = false;
        left = joined = undefined;
      }

      // import ... from "x", export { ... } and export ... from "x"
      if ((isName(node, "import") && !isGroup(items[index + 1], "(") && !isOp(items[index + 1], ".")) || (isName(node, "export") && (isGroup(items[index + 1], "{") || isOp(items[index + 1], "*") || (isName(items[index + 1], "type") && isGroup(items[index + 2], "{"))))) {
        const isImport = isName(node, "import");
        const names: string[] = [];
        for (index += 1; index < items.length && items[index].kind !== "text"; index += 1) {
          const item = items[index];
          if (isGroup(item)) names.push(...item.items.filter((inner) => isName(inner)).map((inner) => inner.value));
          else if (isName(item)) names.push(item.value);
          if (isOp(items[index + 1], ";") || (isGroup(item) && !isName(items[index + 1], "from"))) break;
        }
        if (items[index]?.kind === "text" && isImport) for (const name of names) imports.set(name, items[index].value);
        continue;
      }

      // import("./x.js"): where a file is does not matter.
      if (isName(node, "import") && isGroup(items[index + 1], "(")) {
        index += 1;
        continue;
      }

      const found = functionAt(items, index);
      if (found) {
        const name = found.name ?? givenName(items, index);
        // new Order() runs the constructor, so it goes by the name of its class.
        const creates = name?.value === "constructor";
        const member = name !== undefined && !creates && (isOp(before, ":") || (found.name === name && !isName(node, "function") && !isName(items[index + 1], "function")));
        const inner = name || unit.kind === "file"
          ? open(unit, { kind: "function", name: creates ? unit.name : name?.value ?? "", label: creates ? `new ${unit.name}` : name?.value ?? "a function without a name", line: (name ?? node).line, member }, items.slice(index, found.end))
          : unit;
        if (found.parameters) parameters(inner, found.parameters);
        read(inner, found.body);
        flush();
        index = found.end - 1;
        continue;
      }
      if (isName(node, "class") && !isOp(before, ".")) {
        const name = isName(items[index + 1]) && !isName(items[index + 1], "extends") ? items[index + 1] : givenName(items, index);
        let body = index + 1;
        while (body < items.length && !isGroup(items[body], "{")) body += 1;
        const inner = open(unit, { kind: "class", name: name?.value ?? "", label: name?.value ?? "a class without a name", line: node.line }, items.slice(index, body + 1));
        inner.refs = new Set(items.slice(index + 1, body).filter((item) => isName(item)).map((item) => item.value));
        if (items[body]) read(inner, items[body].items);
        index = body;
        continue;
      }
      // At a file's level a named value is a part of its own, so a function that uses it can be followed to it.
      if (unit === own && isName(node) && /^(const|let|var)$/.test(node.value) && isName(items[index + 1]) && isOp(items[index + 2], "=") && !functionAt(items, index + 3)) {
        const name = items[index + 1];
        const end = endOfValue(items, index + 3);
        const inner = open(unit, { kind: "value", name: name.value, label: name.value, line: name.line }, items.slice(index + 1, end));
        read(inner, items.slice(index + 1, end));
        index = end - 1;
        continue;
      }

      if (node.kind === "op") {
        if (/^[;,]$/.test(node.value) || node.value === "=>") {
          flush();
          returned = labelled = awaited = false;
          left = joined = undefined;
        } else if (JOINS.test(node.value)) flush(node.value === "&&", node.value);
        else if (node.value === "?") {
          flush(true);
          joined = undefined;
        } else if (node.value === ":" || node.value === "...") {
          flush();
          labelled = false;
          joined = undefined;
        } else if (/^(=|&&=|\|\|=|\?\?=)$/.test(node.value)) {
          const target = run[run.length - 1];
          left = target && "name" in target ? target.name?.text : undefined;
          run = [];
          first = undefined;
        } else if (!/^(\+\+|--|\?\.|\.|@|#)$/.test(node.value)) push(node, node, node);
        continue;
      }
      if (isName(node) && WORDS.has(node.value) && !isOp(before, ".") && !isOp(before, "?.") && !/^(get|set|of|static|as|readonly|public|private|declare|abstract|override|default|satisfies|implements|protected)$/.test(node.value)) {
        if (/^(typeof|instanceof|in)$/.test(node.value)) push({ ...node, kind: "op" }, node, node);
        else if (node.value === "await") awaited = true;
        else if (node.value !== "new") {
          flush();
          returned = node.value === "return";
          labelled = node.value === "case";
          if (/^(if|while)$/.test(node.value) && isGroup(items[index + 1], "(")) {
            index += 1;
            const from = unit.facts.length;
            read(unit, items[index].items, { test: true });
            if (node.value === "if") for (const fact of unit.facts.slice(from)) if (fact.kind === "condition") fact.stops = stops(items, index + 1);
          }
        }
        continue;
      }
      if (isName(node, "of")) {
        flush();
        continue;
      }
      if (isGroup(node, "{")) {
        const isObject = !(before === undefined ? unit.kind === "class" || items.length === 0 : isGroup(before, "(") || isGroup(before, "{") || isOp(before, ";") || isOp(before, "=>") || (isName(before) && /^(else|try|finally|do|catch)$/.test(before.value)) || breaks(before, node));
        if (!isObject) read(unit, node.items);
        else if (isName(before) && /^(const|let|var)$/.test(before.value)) parameters(unit, node);
        else object(unit, node, { ...place, context: place.context ?? left, query: place.query ?? (left && QUERY_PART.test(left) ? left : undefined) });
        if (!isObject) flush();
        continue;
      }

      // One value: a name with everything that is asked of it, a literal, or brackets.
      const created = isName(before, "new");
      const statement = run.length === 0 && Object.keys(place).length === 0 && (awaited || before === undefined || isOp(before, ";") || isGroup(before, "{") || breaks(before, node) || isName(before, "return") || isOp(before, "=>"));
      const from = node;
      let operand: Operand;
      if (node.kind === "name") {
        operand = { name: { text: node.value, property: false, call: false } };
        if (!(isName(before) && /^(const|let|var)$/.test(before.value))) unit.refs.add(node.value);
      } else if (node.kind === "(") {
        // Brackets around one value are that value.
        const literal = node.items.length === 1 && /^(number|text)$/.test(node.items[0].kind) ? node.items[0] : undefined;
        const single = literal ? { literal } : alone(node);
        operand = single ?? { inside: node };
        if (!literal) read(unit, node.items, { ...(place.test || isOp(before, "!") ? { test: !single } : {}) });
      } else if (node.kind === "[") {
        read(unit, node.items, { context: place.context, query: place.query, table: place.table });
        operand = { inside: node };
      } else {
        operand = { literal: node };
        if (isGroup(node, "`")) for (const item of node.items) read(unit, item.items);
      }
      let end = index;
      for (;;) {
        const next = items[end + 1];
        if ((isOp(next, ".") || isOp(next, "?.")) && isName(items[end + 2])) {
          const text = items[end + 2].value;
          // /^x/.test(value): the text is asked something, and stays a text of its own.
          if (operand.literal && written(operand.literal.value)) {
            add(unit, { kind: "text", text: written(operand.literal.value), line: operand.literal.line });
            unit.literals.add(written(operand.literal.value));
          }
          if (isGroup(items[end + 3], "(") || (isOp(items[end + 3], "?.") && isGroup(items[end + 4], "(")) || place.passed) unit.uses.add(text);
          operand = { name: { text, property: true, call: false, of: operand.name && { text: operand.name.text, property: operand.name.property } } };
          end += 2;
        } else if (isOp(next, "?.") && isGroup(items[end + 2])) end += 1;
        else if (isGroup(next, "(") && !breaks(items[end], next)) {
          call(unit, operand, next, created, items[end], statement || awaited);
          operand = operand.name ? { name: { ...operand.name, call: true } } : { inside: next };
          end += 1;
        } else if (isGroup(next, "[") && next.line === items[end].line) {
          read(unit, next.items);
          const key = next.items.length === 1 ? next.items[0] : undefined;
          if (key?.kind === "text") operand = { name: { text: key.value, property: true, call: false } };
          end += 1;
        } else if (isGroup(next, "`")) {
          add(unit, { kind: "text", text: written(next.value), line: next.line, context: operand.name?.text });
          unit.literals.add(written(next.value));
          for (const item of next.items) read(unit, item.items);
          operand = operand.name ? { name: { ...operand.name, call: true } } : { inside: next };
          end += 1;
        } else break;
      }
      push(operand, from, items[end]);
      index = end;
    }
    flush();
  };

  /** Brackets around one name or call: (await user.find()). */
  const alone = (group: Node): Operand | undefined => {
    const items = group.items.filter((item) => !isName(item, "await"));
    let name: Name | undefined;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (isName(item) && !WORDS.has(item.value) && (index === 0 || isOp(items[index - 1], ".") || isOp(items[index - 1], "?."))) name = { text: item.value, property: index > 0, call: false, of: name && { text: name.text, property: name.property } };
      else if (isGroup(item, "(") && name) name = { ...name, call: true };
      else if (!isOp(item, ".") && !isOp(item, "?.")) return undefined;
    }
    return name && { name };
  };

  const call = (unit: CodeUnit, operand: Operand, list: Node, created: boolean, callee: Node, effect: boolean): void => {
    const name = operand.name?.text;
    const parts = split(list.items);
    const path = parts[0]?.length === 1 && parts[0][0].kind === "text" ? parts[0][0].value : undefined;
    const holdsFunction = parts.some((part) => functionAt(part, 0) !== undefined);
    const method = name !== undefined && operand.name?.property === true;
    const route = method && ROUTE.test(name) && (path !== undefined ? parts.length > 1 : holdsFunction);
    if (name === "require" || (name === "route" && path !== undefined)) return;
    if (route || (holdsFunction && path !== undefined)) {
      // A handler that is registered for a path or an event is a function of its own.
      const inner = open(unit, { kind: "function", name: "", label: `${name} ${path ?? ""}`.trim(), line: callee.line }, path === undefined ? list.items : parts.slice(1).flat());
      if (path !== undefined && !route) add(inner, { kind: "text", text: written(path), line: callee.line });
      const handlers = path === undefined ? parts : parts.slice(1);
      if (route) for (const item of handlers.slice(0, -1).flatMap((part) => (isGroup(part[0], "[") ? split(part[0].items) : [part]))) {
        const last = item[item.length - 1];
        if (isName(last) && !functionAt(item, 0)) add(inner, { kind: "call", text: last.value, line: last.line, guard: true });
      }
      for (const part of handlers) {
        const found = functionAt(part, 0);
        if (!found) read(inner, part, { passed: true });
        else {
          if (found.parameters) parameters(inner, found.parameters);
          read(inner, found.body);
        }
      }
      // A router asks these for every route it has.
      if (name === "use") for (const names of ["refs", "uses"] as const) for (const item of inner[names]) unit[names].add(item);
      return;
    }
    const number = parts.find((part) => part.length === 1 && part[0].kind === "number")?.[0];
    // db.order.findMany({ ... }) asks the table order.
    const table = name !== undefined && QUERY.test(name) && operand.name?.of?.property ? operand.name.of.text : undefined;
    parts.forEach((part, index) => {
      if (part.length === 1 && isGroup(part[0], "{")) object(unit, part[0], table ? { query: "", table } : {});
      else if (functionAt(part, 0) && unit.kind !== "file") {
        const found = functionAt(part, 0)!;
        if (found.parameters) parameters(unit, found.parameters);
        read(unit, found.body);
      } else read(unit, part, { context: name && !created && name !== "super" ? `${name}#${index}` : undefined, passed: true, number: number?.value });
    });
    if (!name || created || name === "super") return;
    // A call of a parameter, fn(), says nothing: its name is the author's choice.
    if (!method && !imports.has(name) && !GLOBAL.test(name) && !source.includes(`const ${name} =`) && !source.includes(`function ${name}`)) return;
    add(unit, { kind: table ? "query" : "call", text: table ? `${table}.${name}` : name, line: callee.line, effect: effect || undefined });
  };

  /** Default values in a parameter list or a pattern; its names say nothing. */
  const parameters = (unit: CodeUnit, list: Node): void => {
    for (const part of split(list.items)) {
      const equals = part.findIndex((item) => isOp(item, "="));
      const pattern = part.find((item) => isGroup(item));
      if (pattern && part.indexOf(pattern) < (equals < 0 ? part.length : equals)) parameters(unit, pattern);
      if (equals > 0) read(unit, part.slice(equals + 1), { context: isName(part[equals - 1]) ? part[equals - 1].value : undefined });
    }
  };

  /** An object literal: its values, and its fields when they are part of a query. */
  const object = (unit: CodeUnit, group: Node, place: Place): void => {
    for (const part of split(group.items)) {
      const key = part[0];
      if (isOp(key, "...")) {
        if (place.query) unit.open.add(place.query);
        read(unit, part.slice(1));
        continue;
      }
      const colon = isOp(part[1], ":");
      if (!key || (!colon && part.length > 1) || (key.kind !== "name" && key.kind !== "text" && key.kind !== "number")) {
        read(unit, isGroup(key, "[") && colon ? [...key.items, ...part.slice(2)] : part);
        continue;
      }
      const name = key.value;
      const value = colon ? part.slice(2) : [key];
      const only = value.length === 1 ? value[0] : undefined;
      const plain = only?.kind === "name" && PLAIN.test(only.value) ? only.value : undefined;
      unit.keys.add(name);
      // { list: listOrders } gives a function another name.
      if (only?.kind === "name" && colon && !plain && place.query === undefined && only.value !== name) {
        const alias = open(unit, { kind: "value", name, label: name, line: key.line, member: true }, value);
        alias.refs.add(only.value);
      }
      const inQuery = place.query !== undefined && place.query !== "";
      if (inQuery || /^(true|false)$/.test(plain ?? "")) add(unit, { kind: "field", text: inQuery ? `${place.query}.${name}` : name, line: key.line, value: plain && /^(true|false|null)$/.test(plain) ? plain : undefined, table: place.table });
      const query = place.query === undefined ? (/^(where|select|include|omit|orderBy)$/.test(name) ? name : undefined) : place.query === "" ? (QUERY_PART.test(name) ? name : "") : name;
      if (only && isGroup(only, "{")) object(unit, only, { query, table: place.table });
      else {
        if (query !== undefined && query !== "" && !isGroup(only, "[") && plain === undefined && !inQuery) unit.open.add(name);
        if (functionAt(part, 2) && colon) read(unit, part);
        else read(unit, value, { context: name, query: isGroup(only, "[") ? query : undefined, table: place.table });
      }
    }
  };

  /** The parts between the commas. */
  const split = (items: readonly Node[]): Node[][] => {
    const parts: Node[][] = [[]];
    for (const item of items) {
      if (isOp(item, ",")) parts.push([]);
      else parts[parts.length - 1].push(item);
    }
    return parts.filter((part) => part.length > 0);
  };

  const items = withoutTypes(parse(source));
  own.imports = imports;
  read(own, items);
  return own.facts.length ? [...units, own] : units;
}
