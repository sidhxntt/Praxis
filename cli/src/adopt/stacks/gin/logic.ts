import path from "node:path";
import { Atom, CodeUnit, Fact, Name, newUnit } from "../../logic";
import { withoutComments } from "../../routes";
import { findRoutes, GinRoute, Guard, STATUS_CODES } from "./routes";
import { fieldsOf, GoFile, GoFunction, GoProject, isGroup, isName, isOp, listed, Node, readGo, split, statements } from "./source";

/*
 * Reads Go for the comparison in logic.ts: the functions of a file, and what
 * each one decides, calculates, says, asks the database and calls. Moving code
 * between packages changes how it names things (db.Order becomes Order, *DB
 * becomes repository, requireRole RequireRole), so what is only that is left
 * out: package names, receivers, a capital at the start, and
 * http.StatusNotFound for 404.
 */

/** Functions Go has without an import, and conversions: that they are called says nothing. */
const BUILTIN = /^(append|cap|clear|close|complex|copy|delete|imag|len|make|max|min|new|panic|print|println|real|recover|string|bool|byte|rune|error|any|u?int(8|16|32|64)?|uintptr|float(32|64))$/;
const PLAIN = /^(true|false|nil|iota)$/;
const COMPARES = /^(==|!=|<|>|<=|>=)$/;
const CALCULATES = /^(\+|-|\*|\/|%|&|\||\^|<<|>>|&\^)$/;
const ASSIGNS = /^([-+*/%&|^]|<<|>>|&\^)=$/;

/** A name without the capital that exports it. */
const id = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
/** Calls through a field, s.tools.Get(id): what the field is says which package answers. */
const through = new WeakMap<CodeUnit, Array<{ field: string; method: string }>>();

/** Names as the code writes them, for the list a person reads. */
const spelled = new Map<string, string>();
export const asWritten = (call: string | null): string | null => call && call.replace(/\b(\w+)\(\)/g, (all, name: string) => (spelled.has(name) ? `${spelled.get(name)}()` : all));

/** A text as it reads: a long query on one line. */
const written = (text: string) => text.replace(/\s+/g, " ").trim();

interface Operand {
  name?: Name;
  literal?: Node;
  inside?: Node;
}

interface Place {
  /** The key, variable or call the code is the value of. */
  context?: string;
  /** The value decides which way the code goes. */
  test?: boolean;
  /** The number that is given beside a text: a status and its message. */
  number?: string;
  returned?: boolean;
  /** A statement of its own, or what one is set to. */
  effect?: boolean;
}

/** Reads one file. `module` is the project's module path, to tell its own packages from others; `renamed` from renamedFunctions. */
export function readGoUnits(file: string, source: string, module: string, renamed: ReadonlyMap<string, string> = new Map()): CodeUnit[] {
  return new Reader(readRenamed(file, source, renamed), module).read();
}

/** The file with these names in it, the old one for the new. */
function readRenamed(file: string, source: string, renamed: ReadonlyMap<string, string>): GoFile {
  const go = readGo(file, source);
  if (renamed.size === 0) return go;
  const rename = (items: readonly Node[]): void => {
    for (const item of items) {
      if (isName(item)) item.value = renamed.get(item.value) ?? item.value;
      rename(item.items);
    }
  };
  for (const code of go.functions) {
    rename(code.items);
    code.name = renamed.get(code.name) ?? code.name;
  }
  for (const value of go.values) rename(value.all);
  return go;
}

/**
 * Functions that only got another name, the new one to the old: CanTake for
 * mayTakeTool. A move between packages gives such names, and every call of
 * one would else read as a check that is gone and a new one. The code must be
 * the same and the only one like it, and neither name may be used on the other
 * side, so nothing else goes by it.
 */
export function renamedFunctions(before: GoProject, after: GoProject): Map<string, string> {
  const functions = (project: GoProject, renamed: ReadonlyMap<string, string>) => {
    const found = new Map<string, string[]>();
    for (const { file, source } of project.files) {
      const go = readRenamed(file, source, renamed);
      for (const code of go.functions) {
        const body = new Reader(go, project.module).withoutName(code);
        if (body) found.set(body, [...(found.get(body) ?? []), code.name]);
      }
    }
    return found;
  };
  const words = (project: GoProject) => new Set(project.files.flatMap((file) => [...withoutComments(file.source).matchAll(/[A-Za-z_]\w*/g)].map((match) => match[0])));
  const [old, oldWords, newWords] = [functions(before, new Map()), words(before), words(after)];
  const renamed = new Map<string, string>();
  // Again while there are more: a function that calls a renamed one has the same code only once that name is known.
  for (let known = -1; known < renamed.size;) {
    known = renamed.size;
    for (const [body, names] of functions(after, renamed)) {
      const was = old.get(body);
      if (was?.length === 1 && names.length === 1 && was[0] !== names[0] && !oldWords.has(names[0]) && !newWords.has(was[0])) renamed.set(names[0], was[0]);
    }
  }
  return renamed;
}

class Reader {
  private readonly units: CodeUnit[] = [];
  /** Shared by the functions of the file: name to the package it is from, as a relative path. */
  private readonly imports = new Map<string, string>();

  constructor(private readonly go: GoFile, private readonly module: string) {}

  read(): CodeUnit[] {
    for (const code of this.go.functions) this.function(code);
    for (const type of this.go.types) this.type(type.name, type.line, type.fields ?? [], type.items);
    for (const value of this.go.values) {
      if (value.names.every((name) => name === "_")) continue;
      const unit = this.open("value", value.names[0], value.names[0], value.line, value.all);
      for (const name of value.names) unit.refs.add(id(name));
      listed(value.items).forEach((part, index) => {
        const number = this.operand(part).literal;
        // maxLoans = 3 is compared with its name: a 3 alone is somewhere in every program.
        if (number?.kind === "number" && this.operators(part).length === 0) {
          const name = value.names[index] ?? value.names[0];
          this.add(unit, { kind: "calculation", text: `${id(name)} = ${this.normal(part)}`, shown: `${name} = ${this.shown(part)}`, line: value.line, atoms: [{ name: { text: id(name), property: false, call: false } }, { op: "=" }, ...this.atoms(part)] });
          unit.literals.add(number.value);
        } else this.expression(unit, part, { context: value.names[0] });
      });
    }
    return this.units;
  }

  /** Parameters and code of a function as text, when it does something: a body of a few words is alike in too many places. */
  withoutName(code: GoFunction): string | undefined {
    const body = this.normal(code.items.slice(1), code.receiver?.name ? new Map([[code.receiver.name, "self"]]) : undefined);
    return body.length > 60 ? body : undefined;
  }

  private open(kind: CodeUnit["kind"], name: string, label: string, line: number, body: readonly Node[], parent?: CodeUnit, member = false): CodeUnit {
    const unit = newUnit({ kind, name: id(name), label, file: this.go.file, line, ...(parent ? { parent } : {}), ...(member ? { member } : {}) });
    unit.body = this.normal(body);
    unit.imports = this.imports;
    this.units.push(unit);
    return unit;
  }

  /** The expression as it is in the code. */
  private shown(items: readonly Node[]): string {
    return this.go.source.slice(items[0].start, items[items.length - 1].end).replace(/\s+/g, " ");
  }

  private function(code: GoFunction): void {
    // return &Store{pool: pool}: a constructor that only keeps what it is given decides nothing.
    const [first, more] = statements(code.body);
    if (/^New/.test(code.name) && !more && isName(first?.[0], "return") && isGroup(first[first.length - 1], "{") && listed(first[first.length - 1].items).every((part) => part.length === 3 && isName(part[2]))) return;
    const label = code.receiver ? `${code.receiver.type}.${code.name}` : code.name;
    const own = code.receiver?.name ? new Map([[code.receiver.name, "self"]]) : undefined;
    const unit = this.open("function", code.name, label, code.line, [], undefined, code.receiver !== undefined);
    unit.body = this.normal(code.items, own);
    this.block(unit, code.body);
  }

  /** A struct: what its tags say about names in JSON and what a request must have. */
  private type(name: string, line: number, fields: ReadonlyArray<{ name: string; tag?: string; line: number }>, items: readonly Node[]): void {
    const unit = this.open("class", name, name, line, items);
    for (const field of fields) if (field.tag) this.add(unit, { kind: "text", text: written(field.tag), line: field.line, context: field.name });
    for (const item of items) this.names(unit, item);
  }

  /** Every name in a type, so a function that uses it can be followed to it. */
  private names(unit: CodeUnit, node: Node): void {
    if (isName(node)) unit.refs.add(id(node.value));
    for (const item of node.items) this.names(unit, item);
  }

  /** A type written in place, with the tags of its fields. */
  private typed(unit: CodeUnit, items: readonly Node[]): void {
    items.forEach((item, index) => {
      if (isGroup(item, "{") && isName(items[index - 1], "struct")) for (const field of fieldsOf(item)) if (field.tag) this.add(unit, { kind: "text", text: written(field.tag), line: field.line, context: field.name });
      this.names(unit, item);
    });
  }

  private add(unit: CodeUnit, fact: Omit<Fact, "file">): void {
    unit.facts.push({ ...fact, file: this.go.file });
    if (fact.kind === "text" || fact.kind === "number") unit.literals.add(fact.text);
  }

  /* ------------------------------------------------------------ code as text */

  private folderOf(alias: string): string | undefined {
    const target = this.go.imports.get(alias);
    if (target === undefined || (target !== this.module && !target.startsWith(`${this.module}/`))) return undefined;
    return target.slice(this.module.length + 1);
  }

  /** The code as text that formatting, packages and the receiver's name do not change. */
  private normal(items: readonly Node[], renamed?: ReadonlyMap<string, string>): string {
    const parts: string[] = [];
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      const after = isOp(items[index + 1], ".") && isName(items[index + 2]) && !isOp(items[index - 1], ".") ? items[index + 2] : undefined;
      if (isName(node) && after && this.go.imports.has(node.value)) {
        const status = this.status(node, after);
        if (status !== undefined) parts.push(status);
        if (status !== undefined || this.folderOf(node.value) !== undefined) {
          index += status !== undefined ? 2 : 1;
          continue;
        }
      }
      if (isGroup(node)) parts.push(`${node.kind}${this.normal(node.items, renamed)}${{ "(": ")", "[": "]", "{": "}" }[node.kind as "("]}`);
      else if (node.kind === "text") parts.push(JSON.stringify(written(node.value)));
      else if (isOp(node, ";") || (isOp(node, ",") && (index === items.length - 1 || (index === items.length - 2 && isOp(items[index + 1], ";"))))) continue;
      else parts.push((!isOp(items[index - 1], ".") && renamed?.get(node.value)) || (isName(node) ? id(node.value) : node.value));
    }
    return parts.join(" ");
  }

  /** 404 for http.StatusNotFound. */
  private status(alias: Node, name: Node): string | undefined {
    return this.go.imports.get(alias.value) === "net/http" ? STATUS_CODES.get(name.value) : undefined;
  }

  /* ------------------------------------------------------------- statements */

  private block(unit: CodeUnit, items: readonly Node[]): void {
    // if, for and switch have semicolons of their own before their block.
    let index = 0;
    while (index < items.length) {
      if (isOp(items[index], ";")) {
        index += 1;
        continue;
      }
      let end = index;
      if (isName(items[index]) && /^(if|for|switch|select)$/.test(items[index].value)) {
        end = this.endOfHeader(items, index + 1) + 1;
        while (isName(items[end], "else")) end = isName(items[end + 1], "if") ? this.endOfHeader(items, end + 2) + 1 : end + 2;
      } else while (end < items.length && !isOp(items[end], ";")) end += 1;
      this.statement(unit, items.slice(index, end));
      index = Math.max(end, index + 1);
    }
  }

  /** Where the block of an if, a for or a switch is: the first { that no type is before. */
  private endOfHeader(items: readonly Node[], from: number): number {
    let index = from;
    while (index < items.length) {
      const before = items[index - 1];
      // []string{"a"}, map[string]int{} and struct{}{} are values.
      const literal = index > from && ((isName(before) && (isGroup(items[index - 2], "[") || (isOp(items[index - 2], ".") && isGroup(items[index - 4], "[")))) || isGroup(before, "[") || isName(before, "struct") || isName(before, "interface") || (isGroup(before, "{") && isName(items[index - 2], "struct")));
      const isFunction = isGroup(items[index], "{") && this.functionStart(items, index) >= from;
      if (isGroup(items[index], "{") && !literal && !isFunction) return index;
      index += 1;
    }
    return items.length - 1;
  }

  /** Where the function starts whose body this block is; -1 when it is none. */
  private functionStart(items: readonly Node[], body: number): number {
    for (let index = body - 1; index >= 0; index -= 1) {
      if (isName(items[index], "func")) return isGroup(items[index + 1], "(") ? index : -1;
      if (isGroup(items[index], "{") || isOp(items[index], ";") || isOp(items[index], ",") || isOp(items[index], ":=") || isOp(items[index], "=")) return -1;
    }
    return -1;
  }

  private statement(unit: CodeUnit, items: readonly Node[]): void {
    const [first] = items;
    if (!first) return;
    if (isGroup(first, "{") && items.length === 1) return this.block(unit, first.items);
    if (isName(first)) {
      switch (first.value) {
        case "if": return this.if(unit, items);
        case "for": return this.for(unit, items);
        case "switch":
        case "select": return this.switch(unit, items);
        case "return":
          for (const part of listed(items.slice(1))) this.expression(unit, part, { returned: true });
          return;
        case "go":
        case "defer": return this.expression(unit, items.slice(1), { effect: true });
        case "var":
        case "const":
          for (const entry of isGroup(items[1], "(") ? statements(items[1].items) : [items.slice(1)]) {
            const equals = entry.findIndex((item) => isOp(item, "="));
            // var total int: a name and a type.
            this.typed(unit, entry.slice(1, equals < 0 ? undefined : equals));
            if (equals > 0) this.assignment(unit, [entry[0], ...entry.slice(equals)]);
          }
          return;
        case "type": return this.typed(unit, items.slice(1));
        case "break":
        case "continue":
        case "goto":
        case "fallthrough": return undefined;
      }
      if (isOp(items[1], ":") && items.length > 2) return this.statement(unit, items.slice(2));
    }
    this.assignment(unit, items);
  }

  private assignment(unit: CodeUnit, items: readonly Node[]): void {
    const at = items.findIndex((item) => isOp(item, ":=") || isOp(item, "=") || (item.kind === "op" && ASSIGNS.test(item.value)));
    if (at < 0) {
      this.expression(unit, items.filter((item) => !isOp(item, "++") && !isOp(item, "--")), { effect: true });
      if (isOp(items[items.length - 1], "++") || isOp(items[items.length - 1], "--")) this.calculation(unit, items, items.slice(0, -1), items[items.length - 1].value);
      return;
    }
    const left = listed(items.slice(0, at));
    const right = listed(items.slice(at + 1));
    for (const part of left) if (part.length > 1) this.expression(unit, part, {});
    if (ASSIGNS.test(items[at].value)) this.calculation(unit, items, left[0] ?? [], items[at].value);
    right.forEach((part, index) => {
      const target = left[right.length === left.length ? index : 0] ?? [];
      const name = target[target.length - 1];
      this.expression(unit, part, { effect: true, ...(isName(name) && name.value !== "_" && right.length === left.length ? { context: name.value } : {}) });
    });
  }

  /** total += line.Price */
  private calculation(unit: CodeUnit, items: readonly Node[], target: readonly Node[], operator: string): void {
    const name = this.operand(target)?.name;
    this.add(unit, { kind: "calculation", text: this.normal(items), shown: this.shown(items), line: items[0].line, atoms: [...(name ? [{ name }] : []), { op: operator }, ...this.atoms(items.slice(target.length + 1))] });
  }

  private if(unit: CodeUnit, items: readonly Node[]): void {
    const body = this.endOfHeader(items, 1);
    const header = split(items.slice(1, body), ";");
    const test = header.pop() ?? [];
    for (const part of header) this.statement(unit, part);
    const from = unit.facts.length;
    this.expression(unit, test, { test: true });
    const stops = this.stops(items[body]);
    for (const fact of unit.facts.slice(from)) if (fact.kind === "condition") fact.stops = stops;
    if (items[body]) this.block(unit, items[body].items);
    if (isName(items[body + 1], "else")) this.statement(unit, items.slice(body + 2));
  }

  /** What an if does leaves the function or the loop, always and not only after another condition. */
  private stops(body: Node | undefined): boolean {
    return statements(body?.items ?? []).some(([first]) => isName(first) && /^(return|break|continue|goto|panic)$/.test(first.value));
  }

  private for(unit: CodeUnit, items: readonly Node[]): void {
    const body = this.endOfHeader(items, 1);
    const header = items.slice(1, body);
    const range = header.findIndex((item) => isName(item, "range"));
    if (range >= 0) this.expression(unit, header.slice(range + 1), {});
    else {
      const parts = split(header, ";");
      if (parts.length === 1) this.expression(unit, parts[0], { test: true });
      else parts.forEach((part, index) => (index === 1 ? this.expression(unit, part, { test: true }) : this.statement(unit, part)));
    }
    if (items[body]) this.block(unit, items[body].items);
  }

  private switch(unit: CodeUnit, items: readonly Node[]): void {
    const body = this.endOfHeader(items, 1);
    const header = split(items.slice(1, body), ";");
    const subject = header.length > 1 || (header[0] && !header[0].some((item) => isOp(item, ":=")) && header[0].length > 0) ? header[header.length - 1] : undefined;
    for (const part of header) this.statement(unit, part);
    const block = items[body]?.items ?? [];
    let index = 0;
    while (index < block.length) {
      const isCase = isName(block[index], "case");
      if (!isCase && !isName(block[index], "default")) {
        index += 1;
        continue;
      }
      let colon = index;
      while (colon < block.length && !isOp(block[colon], ":")) colon += 1;
      let end = colon + 1;
      while (end < block.length && !(isName(block[end]) && /^(case|default)$/.test(block[end].value) && (isOp(block[end - 1], ";") || isOp(block[end - 1], ":")))) end += 1;
      if (isCase && isName(items[0], "switch")) {
        for (const part of listed(block.slice(index + 1, colon))) {
          // switch { case a > b: } decides like an if.
          if (!subject && header.length === 0) this.expression(unit, part, { test: true });
          else {
            this.add(unit, { kind: "condition", text: `case ${this.normal(part)}`, shown: `case ${this.shown(part)}`, line: part[0].line, atoms: [{ op: "case" }, ...this.atoms(part)] });
            for (const item of part) if (item.kind === "text" || item.kind === "number") unit.literals.add(written(item.value));
          }
        }
      } else if (isCase) this.statement(unit, block.slice(index + 1, colon));
      this.block(unit, block.slice(colon + 1, end));
      index = end;
    }
  }

  /* ------------------------------------------------------------ expressions */

  /** An expression between two commas: its conditions, calculations, values and calls. */
  private expression(unit: CodeUnit, items: readonly Node[], place: Place): void {
    const joins: Array<{ part: Node[]; before?: string }> = [{ part: [] }];
    for (const item of items) {
      if (isOp(item, "&&") || isOp(item, "||")) joins.push({ part: [], before: item.value });
      else joins[joins.length - 1].part.push(item);
    }
    joins.forEach(({ part, before }, index) => {
      const around = [before, joins[index + 1]?.before].filter((item): item is string => item !== undefined);
      if (part.length) this.term(unit, part, joins.length > 1 ? { ...place, test: true, effect: false } : place, around);
    });
  }

  private term(unit: CodeUnit, items: readonly Node[], place: Place, joins: string[]): void {
    const operators = this.operators(items);
    const values = this.operands(items, operators);
    const atoms = this.atoms(items);
    const compares = operators.some((index) => COMPARES.test(items[index].value)) || (isOp(items[0], "!") && !isOp(items[1], "!"));
    const calculates = operators.some((index) => CALCULATES.test(items[index].value)) && values.length > 1;
    const single = values.length === 1 ? this.operand(values[0]) : undefined;
    const line = items[0].line;
    const isText = values.some((part) => part.length === 1 && part[0].kind === "text");
    let taken = false;
    if (compares || (place.test && !single?.inside && !single?.literal)) {
      const word = single?.name && !single.name.call && PLAIN.test(single.name.text);
      if (!word) this.add(unit, { kind: "condition", text: this.normal(items), shown: this.shown(items), line, atoms, joins });
      taken = true;
    } else if (calculates && !isText) {
      this.add(unit, { kind: "calculation", text: this.normal(items), shown: this.shown(items), line, atoms });
      taken = true;
    } else if (place.returned && single?.name && !single.name.call && /^(true|false)$/.test(single.name.text)) this.add(unit, { kind: "result", text: `return ${single.name.text}`, line });
    for (const value of values) this.value(unit, value, { ...place, effect: place.effect && values.length === 1 && !compares }, joins, taken);
  }

  /** Where the operators between values are; not a sign, a dereference or an address before one. */
  private operators(items: readonly Node[]): number[] {
    return items.flatMap((item, index) => (item.kind === "op" && (COMPARES.test(item.value) || CALCULATES.test(item.value)) && index > 0 && !(items[index - 1].kind === "op" && !isOp(items[index - 1], "...")) && !this.isType(items, index) ? [index] : []));
  }

  /** The * of []*Order{} or map[string]*Order{} belongs to a type. */
  private isType(items: readonly Node[], index: number): boolean {
    return isOp(items[index], "*") && isGroup(items[index - 1], "[") && (index === 1 || isName(items[index - 2], "map") || !isName(items[index - 2]));
  }

  private operands(items: readonly Node[], operators: readonly number[]): Node[][] {
    const parts: Node[][] = [];
    let from = 0;
    for (const index of [...operators, items.length]) {
      if (index > from) parts.push(items.slice(from, index));
      from = index + 1;
    }
    return parts;
  }

  private atoms(items: readonly Node[]): Atom[] {
    const operators = this.operators(items);
    const result: Atom[] = [];
    let from = 0;
    for (const index of [...operators, items.length]) {
      const part = items.slice(from, index);
      if (isOp(part[0], "!") || isOp(part[0], "-")) result.push({ op: part[0].value });
      const value = part.length ? this.operand(part) : undefined;
      if (value) result.push(value.name ? { name: value.name } : value.literal ? { literal: value.literal.kind === "number" ? value.literal.value : JSON.stringify(value.literal.value) } : { op: "(…)" });
      if (index < items.length) result.push({ op: items[index].value });
      from = index + 1;
    }
    return result;
  }

  /** What a value is, by its last name: Status of order.Status, call for order.Total(). */
  private operand(items: readonly Node[]): Operand {
    let index = 0;
    while (items[index]?.kind === "op" && /^[-+!*&^]$|^<-$/.test(items[index].value)) index += 1;
    const first = items[index];
    if (!first) return {};
    if (first.kind === "text" || first.kind === "number") return { literal: first };
    if (isGroup(first)) {
      const inner = first.kind === "(" && first.items.length > 0 && items.length === index + 1 && this.operators(first.items).length === 0 ? this.operand(first.items) : undefined;
      return inner?.name || inner?.literal ? inner : { inside: first };
    }
    if (!isName(first) || first.value === "func") return { inside: first };
    let at = index;
    const status = isOp(items[at + 1], ".") && isName(items[at + 2]) ? this.status(first, items[at + 2]) : undefined;
    if (status !== undefined) return { literal: { ...first, kind: "number", value: status } };
    // orders.StatusPaid is StatusPaid once the code is in that package.
    if (isOp(items[at + 1], ".") && isName(items[at + 2]) && this.go.imports.has(first.value)) at += 2;
    let name: Name = { text: id(items[at].value), property: false, call: false };
    for (at += 1; at < items.length; at += 1) {
      const node = items[at];
      if (isOp(node, ".") && isName(items[at + 1])) {
        name = { text: id(items[at + 1].value), property: true, call: false, of: { text: name.text, property: name.property } };
        at += 1;
      } else if (isGroup(node, "(")) name = { ...name, call: true };
      else if (isGroup(node, "{")) return { inside: node };
    }
    return { name };
  }

  /** Goes through one value: its names, calls, literals and what is inside its brackets. */
  private value(unit: CodeUnit, items: readonly Node[], place: Place, joins: string[], taken: boolean): void {
    const [first] = items;
    if (items.length <= 2 && items[items.length - 1]?.kind !== "op" && (items.length === 1 || first.kind === "op")) {
      const literal = items[items.length - 1];
      if (literal.kind === "number" || literal.kind === "text") {
        const text = literal.kind === "number" ? `${isOp(first, "-") ? "-" : ""}${literal.value}` : written(literal.value);
        if (taken) unit.literals.add(text);
        else if (text || literal.kind === "number") this.add(unit, { kind: literal.kind, text, line: literal.line, context: place.context, joins, ...(literal.kind === "text" ? { number: place.number } : {}) });
        return;
      }
    }
    let name: { text: string; method: boolean; own: boolean; alias: boolean } | undefined;
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      const before = items[index - 1];
      if (isName(node, "func") && isGroup(items[index + 1], "(")) {
        const body = items.findIndex((item, at) => at > index && isGroup(item, "{"));
        if (body < 0) return;
        this.block(unit, items[body].items);
        index = body;
        name = undefined;
      } else if (isName(node)) {
        const after = items[index + 2];
        const alias = !isOp(before, ".") && isOp(items[index + 1], ".") && this.go.imports.has(node.value) && isName(after);
        if (alias) {
          const status = this.status(node, after);
          if (status !== undefined) {
            if (taken) unit.literals.add(status);
            else this.add(unit, { kind: "number", text: status, line: node.line, context: place.context, joins });
            return;
          }
          const folder = this.folderOf(node.value);
          if (folder !== undefined) this.imports.set(id(after.value), `./${path.posix.relative(this.go.folder, folder) || "."}/_`);
          unit.refs.add(id(after.value));
          name = { text: after.value, method: folder === undefined, own: folder !== undefined, alias: true };
          index += 2;
        } else {
          const property = isOp(before, ".");
          if (property) unit.uses.add(id(node.value));
          else if (!PLAIN.test(node.value)) unit.refs.add(id(node.value));
          if (property && isGroup(items[index + 1], "(") && isName(items[index - 2]) && isOp(items[index - 3], ".")) through.set(unit, [...(through.get(unit) ?? []), { field: items[index - 2].value, method: node.value }]);
          name = { text: node.value, method: property, own: false, alias: false };
        }
      } else if (isGroup(node, "(")) {
        // x.(T) asks for a type.
        if (isOp(before, ".")) for (const item of node.items) this.names(unit, item);
        else if (name) this.call(unit, name, node, items[index - 1], place.effect === true && index === items.length - 1);
        else for (const part of listed(node.items)) this.expression(unit, part, { test: place.test });
        name = undefined;
      } else if (isGroup(node, "[")) {
        if (index > 0 && !isName(before, "map")) for (const part of split(node.items, ":")) this.expression(unit, part, {});
        else for (const item of node.items) this.names(unit, item);
      } else if (isGroup(node, "{")) {
        // struct{...}{...}: the type, then the value.
        if (isName(before, "struct") || isName(before, "interface")) this.typed(unit, items.slice(index - 1, index + 1));
        else this.literal(unit, node, name?.text);
        name = undefined;
      }
    }
  }

  /** Order{ID: id, Status: "open"}, gin.H{"error": message}, []string{"a", "b"}. */
  private literal(unit: CodeUnit, group: Node, type: string | undefined): void {
    // Refusal{Status: 404, Message: "no such order"}: the two belong together.
    const numbers = listed(group.items).flatMap((part) => (isOp(part[1], ":") ? this.operand(part.slice(2)).literal ?? [] : [])).filter((item) => item.kind === "number");
    const number = numbers.length === 1 ? numbers[0].value : undefined;
    for (const part of listed(group.items)) {
      const key = isOp(part[1], ":") ? part[0] : undefined;
      if (!key) {
        this.expression(unit, part, type ? { context: type } : {});
        continue;
      }
      unit.keys.add(key.value);
      const value = part.slice(2);
      const word = value.length === 1 && isName(value[0]) && /^(true|false)$/.test(value[0].value) ? value[0].value : undefined;
      if (word) this.add(unit, { kind: "field", text: key.value, line: key.line, value: word });
      else this.expression(unit, value, { context: key.value, number });
    }
  }

  private call(unit: CodeUnit, name: { text: string; method: boolean; alias: boolean }, list: Node, at: Node, effect: boolean): void {
    const parts = listed(list.items);
    const route = name.method && !name.alias && /^(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD|Any|Handle|Match)$/.test(name.text) && parts.length > 1;
    const last = parts[parts.length - 1];
    if (name.method && !name.alias && (route || /^(Group|Use)$/.test(name.text)) && !isName(last?.[0], "func")) {
      // Which routes there are, and what stands before each, is compared by route (connectRoutes).
      for (const item of list.items) this.names(unit, item);
      return;
    }
    if (route && isName(last?.[0], "func")) {
      // A handler written where its route is registered is a function of its own.
      const body = last.find((item) => isGroup(item, "{"));
      const inner = this.open("function", "", `${name.text} ${parts[0]?.[0]?.value ?? ""}`, at.line, last, unit.kind === "function" ? unit : undefined);
      if (body) this.block(inner, body.items);
      for (const item of parts.slice(1, -1).flat()) this.names(unit, item);
      return;
    }
    const number = parts.flatMap((part) => this.operand(part).literal ?? []).find((item) => item.kind === "number");
    parts.forEach((part, index) => this.expression(unit, part, { context: BUILTIN.test(name.text) ? undefined : `${id(name.text)}#${index}`, number: number?.value }));
    // A call of a parameter, next(), says nothing: its name is the author's choice.
    if (BUILTIN.test(name.text) && !name.method) return;
    if (name.method || name.alias || /^[A-Z]/.test(name.text) || this.go.functions.some((item) => item.name === name.text) || unit.refs.has(id(name.text))) {
      if (!spelled.has(id(name.text)) || /^[A-Z]/.test(name.text)) spelled.set(id(name.text), name.text);
      this.add(unit, { kind: "call", text: id(name.text), line: at.line, ...(effect ? { effect: true } : {}) });
    }
  }
}

/* ---------------------------------------------- which functions belong together */

/** The address of a route, whatever its parameters are called. */
const address = (route: Pick<GinRoute, "method" | "path">) => `${route.method} ${route.path.replace(/([:*])\w+/g, "$1")}`;

/**
 * Gives the handler of a route the route's address, on both sides, and what
 * runs before it: a check that is gone from a route is then missing from its
 * handler, though the handler's own code is what it was. `praxis` are the
 * names of the functions Praxis writes itself: its securityHeaders is not the
 * SecurityHeaders the application had.
 */
export function connectRoutes(old: readonly CodeUnit[], now: readonly CodeUnit[], before: GoProject, after: GoProject, praxis: ReadonlySet<string>, renamed: ReadonlyMap<string, string> = new Map()): void {
  const [then, today] = [findRoutes(before), findRoutes(after)].map(({ routes, unmounted }) => [...routes, ...unmounted]);
  const known = new Map(then.map((route) => [address(route), route]));
  const names = new Set(then.flatMap((route) => route.guards.map((guard) => id(guard.name))));
  const exact = new Set(then.flatMap((route) => route.guards.map((guard) => guard.name)));
  for (const route of today) {
    for (const guard of route.guards) {
      const was = renamed.get(guard.name);
      if (was) Object.assign(guard, { name: was, text: guard.text.replace(guard.name, () => was) });
    }
    if (route.handler) route.handler.name = renamed.get(route.handler.name) ?? route.handler.name;
  }
  const mark = (units: readonly CodeUnit[], routes: readonly GinRoute[], isOld: boolean) => {
    /** A handler as it was before the first of its routes was added to it. */
    const first = new Map<CodeUnit, CodeUnit>();
    for (const route of routes) {
      const found = handlerOf(route, units);
      const same = known.get(address(route));
      if (!found || !same) continue;
      let unit = found;
      if (first.has(found)) {
        // Two routes with one handler: each has checks of its own before it, so each is compared.
        unit = copyOf(first.get(found)!);
        (units as CodeUnit[]).push(unit);
      } else first.set(found, copyOf(found));
      unit.route = `${same.method} ${same.path}`;
      // Gin's own two decide nothing about a request.
      const guards = route.guards.filter((guard) => !/^(Logger|Recovery)$/.test(guard.name) && (isOld || exact.has(guard.name) || !praxis.has(guard.name)));
      if (guards.length) unit.body += ` guarded by ${guards.map((guard) => id(guard.text)).join(", ")}`;
      const [file, line] = /^(.*):(\d+)$/.exec(route.source)!.slice(1);
      for (const guard of guards) addGuard(unit, { ...guard, name: id(guard.name) }, file, Number(line), isOld || names.has(id(guard.name)));
    }
  };
  mark(old, then, true);
  mark(now, today, false);
  for (const units of [old, now]) samePackage(units);
  fieldTypes(old as CodeUnit[], before);
  fieldTypes(now as CodeUnit[], after);
}

/**
 * s.tools.Get(id) asks another package: the type of the field says which one,
 * and for an interface the package that has its methods. A name stands for
 * the method there, because a method is looked for beside the caller first.
 */
function fieldTypes(units: CodeUnit[], project: GoProject): void {
  const added = new Map<string, CodeUnit>();
  for (const unit of [...units]) {
    const own = folder(unit.file);
    for (const { field, method } of through.get(unit) ?? []) {
      for (const file of project.package(own)) for (const type of file.types) {
        const found = type.fields?.find((item) => item.name === field);
        if (!found) continue;
        const [, alias, name] = /^\*?(?:(\w+)\.)?(\w+)$/.exec(found.type) ?? [];
        const target = alias ? project.folderOf(file.imports.get(alias)) : undefined;
        for (const where of target === undefined ? implementers(project, own, name) : [target]) {
          if (where === own) continue;
          const key = `${where}#${id(method)}`;
          const link = added.get(key) ?? newUnit({ kind: "value", name: key, label: key, file: `${where ? `${where}/` : ""}_`, line: 1 });
          link.uses.add(id(method));
          if (!added.has(key)) units.push(link);
          added.set(key, link);
          unit.refs.add(key);
          unit.imports.set(key, `./${path.posix.relative(own, where) || "."}/_`);
        }
      }
    }
  }
}

/** Packages with every method of an interface of this one: those it imports, else any. */
function implementers(project: GoProject, own: string, name: string | undefined): string[] {
  const type = project.package(own).flatMap((file) => file.types).find((item) => item.name === name);
  const body = type?.items.find((item, index) => isGroup(item, "{") && isName(type.items[index - 1], "interface"));
  const methods = statements(body?.items ?? []).filter((part) => isName(part[0]) && isGroup(part[1], "(")).map((part) => part[0].value);
  if (methods.length === 0) return [];
  const folders = [...new Set(project.files.map((file) => file.folder))].filter((where) => where !== own && methods.every((method) => project.package(where).some((file) => file.functions.some((code) => code.receiver && code.name === method))));
  const imported = folders.filter((where) => project.package(own).some((file) => [...file.imports.values()].some((target) => project.folderOf(target) === where)));
  return imported.length ? imported : folders.slice(0, 3);
}

function addGuard(unit: CodeUnit, { name, text, values }: Guard, file: string, line: number, wasThere: boolean): void {
  unit.refs.add(name);
  // Known by its name wherever it is from, a library included.
  if (!unit.imports.has(name)) unit.imports.set(name, "./_");
  if (wasThere) unit.facts.unshift({ kind: "call", text: name, file, line, guard: true });
  // What it is given decides who gets in. One that no route had is new, and listed as a condition.
  if (values.length || !wasThere) unit.facts.unshift({ kind: "condition", text: `before it, ${text}`, file, line, atoms: [{ name: { text: name, property: false, call: true } }, ...values.map((value) => ({ literal: JSON.stringify(value) }))] });
}

/** It has no name: the function itself is there under that. */
function copyOf(unit: CodeUnit): CodeUnit {
  const copy = { ...unit, name: "", facts: [...unit.facts], refs: new Set(unit.refs), uses: new Set(unit.uses) };
  const calls = through.get(unit);
  if (calls) through.set(copy, calls);
  return copy;
}

function handlerOf({ handler }: GinRoute, units: readonly CodeUnit[]): CodeUnit | undefined {
  if (!handler) return undefined;
  if (!handler.name) return units.find((unit) => unit.name === "" && unit.file === handler.file && unit.line === handler.line);
  const named = units.filter((unit) => unit.kind === "function" && unit.name === id(handler.name));
  const inside = handler.folder === undefined ? [] : named.filter((unit) => folder(unit.file) === handler.folder);
  // GetOrder of the queries is not getOrder of the handlers, though a move may turn one into the other.
  const exact = (list: readonly CodeUnit[]) => list.filter((unit) => unit.label.split(".").pop() === handler.name);
  const elsewhere = exact(named).length ? exact(named) : named;
  return exact(inside)[0] ?? inside[0] ?? (elsewhere.length === 1 ? elsewhere[0] : undefined);
}

const folder = (file: string) => (path.posix.dirname(file) === "." ? "" : path.posix.dirname(file));

/** In Go a function of the same package needs no import, whichever file it is in. */
function samePackage(units: readonly CodeUnit[]): void {
  const names = new Map<string, Map<string, string>>();
  for (const unit of units) if (unit.name && !unit.member) names.set(folder(unit.file), (names.get(folder(unit.file)) ?? new Map<string, string>()).set(unit.name, unit.file));
  for (const unit of new Map(units.map((item) => [item.imports, item])).values()) {
    for (const [name, file] of names.get(folder(unit.file)) ?? []) if (file !== unit.file && !unit.imports.has(name)) unit.imports.set(name, "./_");
  }
}
