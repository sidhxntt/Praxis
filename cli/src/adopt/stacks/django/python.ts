/*
 * Python as statements, tokens and brackets: enough to find the routes of a
 * URLconf, the settings and the functions of a file, without a parser of the
 * whole language. What it cannot read it takes as it comes; it never fails.
 */

/** A token, or what is between two brackets. A text keeps the expressions of its {placeholders} in `items`. */
export interface Node {
  kind: "name" | "number" | "text" | "op" | "(" | "[" | "{";
  value: string;
  items: Node[];
  start: number;
  end: number;
  line: number;
}

/** A line of code, however many it is written on. */
export interface Statement {
  nodes: Node[];
  line: number;
  /** What is indented below it, or after its colon. */
  body?: Statement[];
}

const CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const OPERATORS = /\*\*=|\/\/=|>>=|<<=|\.\.\.|:=|->|==|!=|<=|>=|\*\*|\/\/|<<|>>|[-+*/%@&|^]=|[^\s\w]/y;
const TEXT = /[rbuft]{0,2}("""|'''|"|')/iy;
const WORD = /[A-Za-z_¡-￿][\w¡-￿]*|\d[\w.]*(?:(?<=[\d._][eE])[-+]\d+)?|\.\d\w*/y;
const COMPOUND = /^(def|class|if|elif|else|for|while|try|except|finally|with|async|match|case)$/;

export const isName = (node: Node | undefined, value?: string): boolean => node?.kind === "name" && (value === undefined || node.value === value);
export const isOp = (node: Node | undefined, value: string): boolean => node?.kind === "op" && node.value === value;
export const isGroup = (node: Node | undefined, kind?: "(" | "[" | "{"): boolean => node !== undefined && (kind === undefined ? /^[([{]$/.test(node.kind) : node.kind === kind);

/** The parts between two operators, such as the commas of an argument list. Empty ones are left out. */
export function split(items: readonly Node[], operator = ","): Node[][] {
  const parts: Node[][] = [[]];
  for (const item of items) {
    if (isOp(item, operator)) parts.push([]);
    else parts[parts.length - 1].push(item);
  }
  return parts.filter((part) => part.length > 0);
}

class Reader {
  private at = 0;
  private line = 1;

  constructor(private readonly source: string, line = 1) {
    this.line = line;
  }

  private move(to: number): void {
    for (; this.at < to && this.at < this.source.length; this.at += 1) if (this.source[this.at] === "\n") this.line += 1;
  }

  private match(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at;
    return pattern.exec(this.source);
  }

  /** Spaces, comments and joined lines; in brackets, line breaks too. */
  private skip(inside: boolean): void {
    const found = this.match(inside ? /(?:\s|\\\n|#[^\n]*)+/y : /(?:[ \t\r\f]|\\\r?\n|#[^\n]*)+/y);
    if (found) this.move(this.at + found[0].length);
  }

  private text(opening: RegExpExecArray): Node {
    const node: Node = { kind: "text", value: "", items: [], start: this.at, end: this.at, line: this.line };
    const [, quote] = opening;
    const prefix = opening[0].slice(0, -quote.length).toLowerCase();
    let end = this.at + opening[0].length;
    const from = end;
    const { source } = this;
    while (end < source.length && !source.startsWith(quote, end) && (quote.length === 3 || source[end] !== "\n")) end += source[end] === "\\" ? 2 : 1;
    end = Math.min(end, source.length);
    node.value = source.slice(from, end);
    if (/[ft]/.test(prefix)) this.placeholders(node);
    if (!prefix.includes("r")) node.value = node.value.replace(/\\(["'])/g, "$1").replace(/\\\n/g, "");
    this.move(end + quote.length);
    node.end = this.at;
    return node;
  }

  /** f"{order.total:.2f} due": the text is "{…} due", and order.total is code. */
  private placeholders(node: Node): void {
    const { value } = node;
    let text = "";
    for (let index = 0; index < value.length; index += 1) {
      if (value.startsWith("{{", index) || value.startsWith("}}", index)) {
        text += value.slice(index, index + 2);
        index += 1;
        continue;
      }
      if (value[index] !== "{") {
        text += value[index];
        continue;
      }
      let depth = 0;
      let end = index + 1;
      for (; end < value.length && !(depth === 0 && value[end] === "}"); end += 1) depth += "([{".includes(value[end]) ? 1 : ")]}".includes(value[end]) ? -1 : 0;
      const [, code, rest] = /^((?:[^!:]|!=|\[[^\]]*\]|\([^)]*\))*)([^]*)$/.exec(value.slice(index + 1, end))!;
      node.items.push({ kind: "(", value: "", items: new Reader(code.replace(/=\s*$/, ""), this.line).expression(), start: node.start, end: node.start, line: this.line });
      text += `{…${rest}}`;
      index = end;
    }
    node.value = text;
  }

  /** Tokens up to the closing bracket, or up to the end of the line. */
  private nodes(close?: string): Node[] {
    const items: Node[] = [];
    for (;;) {
      this.skip(close !== undefined);
      const character = this.source[this.at];
      if (character === undefined || character === "\n" || character === close) return items;
      const opening = this.match(TEXT);
      const last = items[items.length - 1];
      if (opening) {
        const text = this.text(opening);
        // "one " "text": two texts beside each other are one.
        if (last?.kind === "text") Object.assign(last, { value: last.value + text.value, end: text.end, items: [...last.items, ...text.items] });
        else items.push(text);
      } else if (character in CLOSE) {
        const group: Node = { kind: character as "(" | "[" | "{", value: "", items: [], start: this.at, end: this.at, line: this.line };
        this.move(this.at + 1);
        group.items = this.nodes(CLOSE[character]);
        this.move(this.at + 1);
        group.end = this.at;
        items.push(group);
      } else {
        const word = this.match(WORD)?.[0];
        const value = word ?? this.match(OPERATORS)?.[0] ?? character;
        const kind = word === undefined ? "op" : /^[.\d]/.test(word) ? "number" : "name";
        items.push({ kind, value: kind === "number" ? value.replace(/_/g, "") : value, items: [], start: this.at, end: this.at + value.length, line: this.line });
        this.move(this.at + value.length);
      }
    }
  }

  expression(): Node[] {
    return this.nodes(" ");
  }

  statements(): Statement[] {
    const root: Statement[] = [];
    /** The blocks that are open, with how far each is indented. */
    const blocks: Array<{ indent: number; body: Statement[] }> = [{ indent: -1, body: root }];
    while (this.at < this.source.length) {
      const indent = (this.match(/[ \t\f]*/y)?.[0] ?? "").replace(/\t/g, "        ").length;
      const nodes = this.nodes();
      if (this.source[this.at] === "\n") this.move(this.at + 1);
      if (nodes.length === 0) continue;
      while (blocks.length > 1 && indent <= blocks[blocks.length - 1].indent) blocks.pop();
      const { body } = blocks[blocks.length - 1];
      const colon = COMPOUND.test(nodes[0].value) && nodes[0].kind === "name" ? headerEnd(nodes) : -1;
      if (colon < 0) {
        body.push(...simple(nodes));
        continue;
      }
      const statement: Statement = { nodes: nodes.slice(0, colon), line: nodes[0].line, body: simple(nodes.slice(colon + 1)) };
      body.push(statement);
      if (statement.body!.length === 0) blocks.push({ indent, body: statement.body! });
    }
    return root;
  }
}

/** The colon that ends "if x:", which is not the one of a lambda. */
function headerEnd(nodes: readonly Node[]): number {
  let lambdas = 0;
  for (let index = 0; index < nodes.length; index += 1) {
    if (isName(nodes[index], "lambda")) lambdas += 1;
    else if (isOp(nodes[index], ":") && lambdas-- === 0) return index;
  }
  return -1;
}

const simple = (nodes: readonly Node[]): Statement[] => split(nodes, ";").map((part) => ({ nodes: part, line: part[0].line }));

export const parsePython = (source: string): Statement[] => new Reader(source.replace(/\r\n?/g, "\n")).statements();

/** Every statement, with those inside others. */
export const allStatements = (statements: readonly Statement[]): Statement[] => statements.flatMap((item) => [item, ...allStatements(item.body ?? [])]);

/* ---------------------------------------------------------------- reading it */

/** A dotted name at `at`: shop.orders.views, and the index after it. */
export function dotted(nodes: readonly Node[], at = 0): { name: string; end: number } | undefined {
  if (!isName(nodes[at])) return undefined;
  let name = nodes[at].value;
  let end = at + 1;
  while (isOp(nodes[end], ".") && isName(nodes[end + 1])) {
    name += `.${nodes[end + 1].value}`;
    end += 2;
  }
  return { name, end };
}

/** A call that is the whole of these tokens: its dotted name and its arguments. */
export function callOf(nodes: readonly Node[]): { name: string; list: Node } | undefined {
  const callee = dotted(nodes);
  return callee && nodes.length === callee.end + 1 && isGroup(nodes[callee.end], "(") ? { name: callee.name, list: nodes[callee.end] } : undefined;
}

/** The arguments of a call by position, and by name. */
export function argumentsOf(list: Node): { positional: Node[][]; named: Map<string, Node[]> } {
  const positional: Node[][] = [];
  const named = new Map<string, Node[]>();
  for (const part of split(list.items)) {
    if (isName(part[0]) && isOp(part[1], "=")) named.set(part[0].value, part.slice(2));
    else positional.push(part);
  }
  return { positional, named };
}

/** The text these tokens are, when they are one. */
export const textOf = (nodes: readonly Node[] | undefined): string | undefined => (nodes?.length === 1 && nodes[0].kind === "text" && nodes[0].items.length === 0 ? nodes[0].value : undefined);

/** name = value, name += value and name: type = value. */
export function assignment({ nodes }: Statement): { name: string; operator: string; value: Node[] } | undefined {
  if (!isName(nodes[0])) return undefined;
  const at = isOp(nodes[1], ":") ? nodes.findIndex((node) => isOp(node, "=")) : 1;
  const operator = nodes[at];
  return operator?.kind === "op" && /^(=|\+=)$/.test(operator.value) ? { name: nodes[0].value, operator: operator.value, value: nodes.slice(at + 1) } : undefined;
}

export interface Import {
  /** The name it has in the file; "*" for all of a module. */
  local: string;
  /** Dots first for a relative one: "..models". */
  module: string;
  /** The name it has there; undefined when the module itself is imported. */
  name?: string;
}

export function importsOf({ nodes }: Statement): Import[] {
  if (isName(nodes[0], "import")) {
    return split(nodes.slice(1)).flatMap((part) => {
      const module = dotted(part);
      if (!module) return [];
      return [{ module: module.name, local: isName(part[module.end], "as") ? part[module.end + 1]?.value ?? module.name : module.name }];
    });
  }
  if (!isName(nodes[0], "from")) return [];
  const at = nodes.findIndex((node) => isName(node, "import"));
  if (at < 0) return [];
  const module = nodes.slice(1, at).map((node) => node.value).join("");
  const names = isGroup(nodes[at + 1], "(") ? nodes[at + 1].items : nodes.slice(at + 1);
  return split(names).map((part) => ({ module, name: part[0].value, local: isName(part[1], "as") ? part[2]?.value ?? part[0].value : part[0].value }));
}

export const isImport = ({ nodes }: Statement): boolean => isName(nodes[0], "import") || (isName(nodes[0], "from") && nodes.some((node) => isName(node, "import")));

/* ------------------------------------------------------------- where files are */

const moduleOf = (file: string) => file.replace(/(?:\/__init__)?\.py$/, "").split("/").join(".");

/** Finds the project's own files by the names Python has for them. */
export class Modules {
  private readonly files = new Map<string, string>();

  constructor(files: Iterable<string>) {
    for (const file of files) if (file.endsWith(".py")) this.files.set(moduleOf(file), file);
  }

  /** The dotted name an import in `file` stands for, without its dots at the start. */
  absolute(file: string, module: string): string {
    const dots = /^\.*/.exec(module)![0].length;
    if (dots === 0) return module;
    const parts = file.replace(/\.py$/, "").split("/");
    return [...parts.slice(0, parts.length - dots), ...(module.length > dots ? [module.slice(dots)] : [])].join(".");
  }

  /** The file of a module. Some projects put a folder such as src/ on Python's path, so a name may lack its start. */
  file(module: string): string | undefined {
    const exact = this.files.get(module);
    if (exact) return exact;
    const ends = [...this.files].filter(([name]) => name.endsWith(`.${module}`));
    return ends.length === 1 ? ends[0][1] : undefined;
  }

  /** What an import gives: the file, and the name in it, or none when it is the module itself. */
  target(file: string, { module, name }: Pick<Import, "module" | "name">): { file: string; name?: string } | undefined {
    const from = this.absolute(file, module);
    if (name === undefined || name === "*") {
      const found = this.file(from);
      return found ? { file: found } : undefined;
    }
    const inner = this.file(`${from}.${name}`);
    if (inner) return { file: inner };
    const outer = this.file(from);
    return outer ? { file: outer, name } : undefined;
  }
}
