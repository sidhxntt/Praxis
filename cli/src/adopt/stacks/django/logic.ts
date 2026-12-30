import { Atom, CodeUnit, Fact, Name, newUnit } from "../../logic";
import { Import, importsOf, isGroup, isImport, isName, isOp, Modules, Node, parsePython, split, Statement } from "./python";

/*
 * Reads Python for the comparison in ../../logic.ts: which functions, classes
 * and class attributes a file has, and what each one decides, calculates,
 * says, asks the database and calls. In a Django project much of the logic is
 * in attributes, permission_classes = [IsOwner], so each is a part of its own.
 */

const KEYWORDS = new Set("and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield".split(" "));
const COMPARES = /^(==|!=|<|>|<=|>=|in|not in|is|is not|not)$/;
const CALCULATES = /^([-+*/%|&^~]|\/\/|\*\*|<<|>>|@)$/;
const PLAIN = /^(True|False|None)$/;
/** Methods only a query has, whatever they are asked of. */
const QUERY = /^(filter|exclude|order_by|annotate|alias|aggregate|select_related|prefetch_related|select_for_update|values_list|distinct|exists|in_bulk|get_or_create|update_or_create|bulk_create|bulk_update|only|defer)$/;
/** Functions that ask for a row, with the fields it must have. */
const SHORTCUT = /^get_(object|list)_or_404$/;
/** Decorators that describe a view for the API's document. They change nothing it answers. */
const DOCUMENTS = /^(extend_schema\w*|swagger_auto_schema|override)$/;
/** Modules that share the names of their functions and not what they do: secrets.choice and random.choice, timezone.now and datetime.now. */
const TELLING = /^(secrets|random|hashlib|hmac|math|time|datetime|timezone)$/;
/** Names that are there without an import. */
const BUILTIN = /^([A-Z]\w*|abs|all|any|bool|bytes|dict|divmod|enumerate|filter|float|format|getattr|hasattr|int|isinstance|issubclass|iter|len|list|map|max|min|next|open|pow|range|reversed|round|set|setattr|delattr|sorted|str|sum|super|tuple|type|zip)$/;

/** Annotations and what else is there for a type checker: def f(x: int = 1) -> str and total: int = 0. */
function withoutTypes(items: readonly Node[]): Node[] {
  return split(items).flatMap((part, index) => {
    const colon = part.findIndex((node) => isOp(node, ":"));
    const equals = part.findIndex((node) => isOp(node, "="));
    const kept = colon < 0 ? part : [...part.slice(0, colon), ...(equals > colon ? part.slice(equals) : [])];
    return index === 0 ? kept : [comma, ...kept];
  });
}
const comma: Node = { kind: "op", value: ",", items: [], start: 0, end: 0, line: 0 };

const CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };

/** (one value), where the brackets are only there to write it on several lines. */
function unwrapped(items: readonly Node[]): readonly Node[] {
  const [only] = items;
  return items.length === 1 && isGroup(only, "(") && only.items.length > 0 && !only.items.some((node) => isOp(node, ",") || isName(node, "for") || isName(node, "yield") || isOp(node, ":=")) ? unwrapped(only.items) : items;
}

/** The code as text that formatting does not change. */
function normal(items: readonly Node[]): string {
  const parts: string[] = [];
  let from = 0;
  const flush = (to: number) => {
    const run = unwrapped(items.slice(from, to));
    run.forEach((node) => {
      if (isGroup(node)) {
        const last = node.items[node.items.length - 1];
        const inside = isOp(last, ",") && !(node.kind === "(" && split(node.items).length === 1) ? node.items.slice(0, -1) : node.items;
        parts.push(`${node.kind}${normal(inside)}${CLOSE[node.kind]}`);
      } else parts.push(node.kind === "text" ? JSON.stringify(written(node.value)) + node.items.map((item) => `(${normal(item.items)})`).join("") : node.value);
    });
  };
  items.forEach((node, index) => {
    if ((node.kind === "op" && /^(,|:|=|\+=|-=|\*=|\/=|:=)$/.test(node.value)) || (node.kind === "name" && /^(return|in|if|else|elif|while|and|or|not|yield|await|assert)$/.test(node.value))) {
      flush(index);
      parts.push(node.value);
      from = index + 1;
    }
  });
  flush(items.length);
  return parts.filter(Boolean).join(" ");
}

/** A text as it reads, however it was written: without escapes, and with a long one on one line. */
const written = (text: string) => text
  .replace(/\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})/g, (_all, long: string | undefined, short: string) => String.fromCodePoint(Number.parseInt(long ?? short, 16)))
  .replace(/(?:\\[nrt]|\s)+/g, " ")
  .trim();

const isDocstring = ({ nodes }: Statement) => nodes.length === 1 && nodes[0].kind === "text";
/** What runs: no imports, docstrings, bare annotations or "if TYPE_CHECKING". */
const running = (statements: readonly Statement[]): Statement[] => statements.filter((item) => !isImport(item) && !isDocstring(item) && !isName(item.nodes[0], "pass")
  && !(isName(item.nodes[0], "if") && item.nodes.some((node) => isName(node, "TYPE_CHECKING"))) && !(item.nodes.length > 1 && isName(item.nodes[0]) && isOp(item.nodes[1], ":") && !item.nodes.some((node) => isOp(node, "="))));

/** A statement without its annotation: total: int = 0. */
function untyped(nodes: readonly Node[]): readonly Node[] {
  if (!isOp(nodes[1], ":") || !isName(nodes[0]) || KEYWORDS.has(nodes[0].value)) return nodes;
  return [nodes[0], ...nodes.slice(nodes.findIndex((node) => isOp(node, "=")))];
}

function normalAll(statements: readonly Statement[]): string {
  return running(statements).map((item) => `${normal(header(item))}${item.body ? ` : { ${normalAll(item.body)} }` : ""}`).join(" ; ");
}

/** The first line of a statement: of a function without its types, of a class without the ones in square brackets. */
function header({ nodes }: Statement): readonly Node[] {
  const at = isName(nodes[0], "async") ? 1 : 0;
  if (isName(nodes[at], "def") && isGroup(nodes[at + 2], "(")) return [...nodes.slice(0, at + 2), { ...nodes[at + 2], items: withoutTypes(nodes[at + 2].items) }];
  // class Orders(Serializer[Order]) only says a type; nor does an empty class A().
  if (isName(nodes[0], "class")) return isGroup(nodes[2], "(") && nodes[2].items.length ? [...nodes.slice(0, 2), { ...nodes[2], items: nodes[2].items.filter((node) => !isGroup(node, "[")) }] : nodes.slice(0, 2);
  return untyped(nodes);
}

/** True, models.PROTECT or Status.OPEN: a name that is a value, not one the author chose for a variable. */
function constant(items: readonly Node[]): string | undefined {
  const last = items[items.length - 1];
  const named = isName(last) && /^[A-Z]/.test(last.value) && items.every((node, index) => (index % 2 === 0 ? isName(node) : isOp(node, ".")));
  return named ? last.value : undefined;
}

/** 5, -5 or "open": expression() makes a fact of it, with the name it is given to. */
const isLiteralValue = (items: readonly Node[]): boolean => items.length > 0 && items.length <= 2 && /^(number|text)$/.test(items[items.length - 1].kind);

/** serializers.OrderSerializer as OrderSerializer: where a name comes from is what a move changes. */
const unqualified = (items: readonly Node[]): Node[] => items.flatMap((node, index) => {
  const after = items[index + 1];
  if ((isName(node) && isOp(after, ".") && isName(items[index + 2])) || (isOp(node, ".") && isName(items[index - 1]) && isName(after))) return [];
  return [node.items.length && isGroup(node) ? { ...node, items: unqualified(node.items) } : node];
});

interface Operand {
  name?: Name;
  literal?: Node;
  /** Brackets around more than one value. */
  inside?: Node;
}

interface Place {
  /** The key or call the code is the value of. */
  context?: string;
  /** The part of a query it is in. */
  query?: string;
  table?: string;
  /** The value decides which way the code goes. */
  test?: boolean;
  /** An argument, so a function may be given by its name. */
  passed?: boolean;
  /** The number that is given beside a text: a status and its message. */
  number?: string;
}

/** Reads one file. */
export function readPython(file: string, source: string): CodeUnit[] {
  const statements = parsePython(source);
  const units: CodeUnit[] = [];
  const own = newUnit({ kind: "file", name: "", label: "the code outside its functions", file, line: 1 });
  const imports = new Map<string, string>();
  own.imports = imports;
  const defined = new Set<string>();
  for (const { nodes } of statements) {
    const at = isName(nodes[0], "async") ? 1 : 0;
    if ((isName(nodes[at], "def") || isName(nodes[at], "class")) && nodes[at + 1]) defined.add(nodes[at + 1].value);
  }
  const remember = (item: Import) => imports.set(item.local.split(".")[0], `${item.module}:${item.name ?? ""}`);

  const add = (unit: CodeUnit, fact: Omit<Fact, "file">) => unit.facts.push({ ...fact, file });
  const open = (parent: CodeUnit, given: Pick<CodeUnit, "kind" | "name" | "label" | "line" | "member">, body: string): CodeUnit => {
    const unit = newUnit({ ...given, file, ...(parent.kind === "file" ? {} : { parent }) });
    // permission_classes = [AllowAny] says nothing without the class it opens: two views may have the same line.
    unit.body = given.member ? `${parent.label}: ${body}` : body;
    unit.imports = imports;
    units.push(unit);
    return unit;
  };
  const labelled = (parent: CodeUnit, name: string) => (parent.kind === "class" ? `${parent.label}.${name}` : name);
  const shown = (items: readonly Node[]): Pick<Fact, "text" | "shown"> => ({ text: normal(items), shown: items[0].start === items[items.length - 1].end ? normal(items) : source.replace(/\r\n?/g, "\n").slice(items[0].start, items[items.length - 1].end).replace(/\s+/g, " ") });

  /* ------------------------------------------------------ statements */

  /** Every way through it leaves the function or the loop. */
  const stops = (body: readonly Statement[]): boolean => body.some(({ nodes }) => isName(nodes[0]) && /^(return|raise|continue|break)$/.test(nodes[0].value));

  const block = (unit: CodeUnit, body: readonly Statement[]): void => {
    let decorators: Statement[] = [];
    for (const statement of body) {
      if (isImport(statement)) importsOf(statement).forEach(remember);
      if (isOp(statement.nodes[0], "@")) {
        decorators.push(statement);
        continue;
      }
      read(unit, statement, decorators);
      decorators = [];
    }
  };

  const read = (unit: CodeUnit, statement: Statement, decorators: readonly Statement[]): void => {
    if (running([statement]).length === 0) return;
    const { line, body } = statement;
    const nodes = untyped(statement.nodes);
    const [first] = nodes;
    const at = isName(first, "async") ? 1 : 0;
    const word = isName(nodes[at]) ? nodes[at].value : "";

    if ((word === "def" || word === "class") && nodes[at + 1]) {
      const name = nodes[at + 1].value;
      const kept = decorators.filter((item) => !DOCUMENTS.test(decorated(item).name));
      const code = [...kept.map((item) => normal(item.nodes)), `${normal(header(statement))} : { ${normalAll(body ?? [])} }`].join(" ; ");
      // A function in another is part of that one.
      if (word === "def" && unit.kind === "function") {
        block(unit, body ?? []);
        return;
      }
      // Order() runs its constructor, so that goes by the name of the class.
      const creates = word === "def" && name === "__init__" && unit.kind === "class";
      const inner = open(unit, { kind: word === "def" ? "function" : "class", name: creates ? unit.name : name, label: creates ? `${unit.label}()` : labelled(unit, name), line, member: unit.kind === "class" && !creates ? true : undefined }, code);
      for (const item of kept) decorator(inner, item);
      const list = nodes[at + 2];
      if (word === "class") {
        for (const part of isGroup(list, "(") ? split(list.items) : []) {
          const base = part.filter((node) => isName(node)).pop();
          if (!base || isOp(part[1], "=")) continue;
          // class OrderView(OwnerOnlyMixin, APIView): losing the first one opens the view.
          add(inner, { kind: "call", text: base.value, line: base.line, guard: true });
          for (const node of part) if (isName(node)) inner.refs.add(node.value);
        }
      } else if (isGroup(list, "(")) parameters(inner, list);
      block(inner, body ?? []);
      return;
    }

    // A named value at a file's level or in a class is a part of its own.
    if (unit.kind !== "function" && isName(first) && isOp(nodes[1], "=") && !body && nodes.length > 2) {
      // The name of an app is where it is. Its label, which the database knows, is compared with that.
      if (first.value === "name" && unit.refs.has("AppConfig")) return;
      const value = unwrapped(nodes.slice(2));
      const inner = open(unit, { kind: "value", name: first.value, label: labelled(unit, first.value), line, member: unit.kind === "class" ? true : undefined }, normal([...nodes.slice(0, 2), ...value]));
      attribute(inner, first.value, value);
      return;
    }

    switch (word) {
      case "if":
      case "elif":
      case "while": {
        const from = unit.facts.length;
        expression(unit, nodes.slice(1), { test: true });
        if (word !== "while") for (const fact of unit.facts.slice(from)) if (fact.kind === "condition") fact.stops = stops(body ?? []);
        break;
      }
      case "assert":
        expression(unit, split(nodes.slice(1))[0] ?? [], { test: true });
        break;
      case "for": {
        const into = nodes.findIndex((node) => isName(node, "in"));
        expression(unit, nodes.slice(into + 1));
        break;
      }
      case "with":
        for (const part of split(nodes.slice(at + 1).flatMap((node, _index, all) => (all.length === 1 && isGroup(node, "(") ? node.items : [node])))) expression(unit, part.slice(0, part.findIndex((node) => isName(node, "as")) < 0 ? undefined : part.findIndex((node) => isName(node, "as"))), {}, true);
        break;
      case "except": {
        const caught = nodes.slice(1, nodes.findIndex((node) => isName(node, "as")) < 0 ? undefined : nodes.findIndex((node) => isName(node, "as")));
        const names = caught.flatMap((node) => (isGroup(node) ? node.items : [node])).filter((node) => isName(node));
        for (const node of names) unit.refs.add(node.value);
        add(unit, { kind: "condition", text: `except ${names.map((node) => node.value).join(", ")}`.trim(), line, atoms: [{ op: "except" }, ...names.map((node): Atom => ({ literal: node.value }))], joins: [] });
        break;
      }
      case "raise": {
        const raised = nodes.slice(1, nodes.findIndex((node) => isName(node, "from")) < 0 ? undefined : nodes.findIndex((node) => isName(node, "from")));
        const names = raised.filter((node) => isName(node));
        // raise NotFound is raise NotFound(): which error it is decides the answer.
        if (names.length && !raised.some((node) => isGroup(node))) {
          add(unit, { kind: "call", text: names[names.length - 1].value, line, effect: true });
          for (const node of names) unit.refs.add(node.value);
        } else expression(unit, raised, {}, true);
        break;
      }
      case "return":
      case "yield": {
        const value = nodes.slice(1);
        if (value.length === 1 && isName(value[0]) && PLAIN.test(value[0].value)) add(unit, { kind: "result", text: `${word} ${value[0].value}`, line });
        else expression(unit, value, {}, true);
        break;
      }
      case "del":
      case "global":
      case "nonlocal":
      case "import":
      case "from":
      case "break":
      case "continue":
      case "else":
      case "try":
      case "finally":
        if (word === "del") expression(unit, nodes.slice(1));
        break;
      default: {
        const sign = nodes.findIndex((node) => node.kind === "op" && /^(=|[-+*/%@&|^]=|\/\/=|\*\*=|<<=|>>=)$/.test(node.value));
        if (sign < 0) {
          expression(unit, nodes, {}, true);
          break;
        }
        const target = nodes.slice(0, sign);
        const name = target.filter((node) => isName(node)).pop()?.value;
        if (target.length > 1) expression(unit, target);
        // order.status = Status.CLOSED: which field is set, and to what when the code says so.
        if (nodes[sign].value === "=" && name && isOp(target[target.length - 2], ".") && !isLiteralValue(nodes.slice(sign + 1))) add(unit, { kind: "field", text: name, value: constant(nodes.slice(sign + 1)), line });
        if (nodes[sign].value !== "=") add(unit, { kind: "calculation", ...shown(nodes), line, atoms: operands(nodes) });
        // One value given to several names: a = b = 1.
        let from = sign + 1;
        for (let next = nodes.findIndex((node, index) => index > sign && isOp(node, "=")); next > 0; next = nodes.findIndex((node, index) => index > next && isOp(node, "="))) from = next + 1;
        expression(unit, nodes.slice(from), { context: name });
      }
    }
    if (body) block(unit, body);
  };

  /** status = models.CharField(...), permission_classes = [IsOwner], lookup_field = "pk". */
  const attribute = (unit: CodeUnit, name: string, value: readonly Node[]): void => {
    const flatNames = (items: readonly Node[]): boolean => items.every((node) => (node.kind === "name" && !KEYWORDS.has(node.value)) || (node.kind === "op" && /^[.,|*]$/.test(node.value)) || (isGroup(node) && node.kind !== "{" && flatNames(node.items)));
    const calls = value.some((node, index) => isGroup(node, "(") && isName(value[index - 1]));
    // Only names: which ones, and in which order, is all it says.
    if (value.length && flatNames(value) && !calls) add(unit, { kind: "field", text: name, value: normal(unqualified(value)), line: value[0].line });
    else {
      const callee = value.filter((node, index) => isName(node) && isGroup(value[index + 1], "(")).map((node) => node.value);
      if (callee.length === 1 && /(Field|Key|Filter|Serializer|Choices)$/.test(callee[0]) && isGroup(value[value.length - 1], "(")) add(unit, { kind: "field", text: name, value: callee[0], line: value[0].line });
    }
    expression(unit, value, { context: name });
  };

  const decorated = ({ nodes }: Statement) => {
    const names: string[] = [];
    let at = 1;
    for (; isName(nodes[at]) || isOp(nodes[at], "."); at += 1) if (isName(nodes[at])) names.push(nodes[at].value);
    return { name: names[names.length - 1] ?? "", root: names[0], list: isGroup(nodes[at], "(") ? nodes[at] : undefined };
  };
  /** @transaction.atomic, @action(detail=True), @permission_classes([IsOwner]): without it the function does something else. */
  const decorator = (unit: CodeUnit, item: Statement): void => {
    const { name, root, list } = decorated(item);
    add(unit, { kind: "field", text: `@${name}`, value: list && list.items.length ? normal(unqualified([list])) : "yes", line: item.line });
    if (root) unit.refs.add(root);
    unit.refs.add(name);
    for (const node of list ? names(list.items) : []) unit.refs.add(node.value);
  };
  const names = (items: readonly Node[]): Node[] => items.flatMap((node) => (isName(node) ? [node] : names(node.items)));

  /** Default values; the names of parameters say nothing. */
  const parameters = (unit: CodeUnit, list: Node): void => {
    for (const part of split(withoutTypes(list.items))) if (isOp(part[1], "=")) expression(unit, part.slice(2), { context: part[0].value });
  };

  /* ----------------------------------------------------- expressions */

  /** The parts of a condition or a calculation, to know it again after a rename. */
  const operands = (items: readonly Node[]): Atom[] => {
    const atoms: Atom[] = [];
    let run: Node[] = [];
    const flush = () => {
      if (run.length) atoms.push(atomOf(run));
      run = [];
    };
    for (let index = 0; index < items.length; index += 1) {
      const [node, next] = [items[index], items[index + 1]];
      const pair = `${node.value} ${next?.value ?? ""}`;
      const operator = isName(node) && isName(next) && /^(not in|is not)$/.test(pair) ? pair : (node.kind === "op" && node.value !== ".") || (isName(node) && /^(in|is|not|and|or)$/.test(node.value)) ? node.value : undefined;
      if (operator === undefined) run.push(node);
      else {
        flush();
        atoms.push({ op: operator });
        if (operator === pair) index += 1;
      }
    }
    flush();
    return atoms;
  };
  const atomOf = (items: readonly Node[]): Atom => {
    const plain = unwrapped(items.filter((node) => !isName(node, "await")));
    if (plain.length === 1 && plain[0].kind === "number") return { literal: plain[0].value };
    if (plain.length === 1 && plain[0].kind === "text") return { literal: JSON.stringify(written(plain[0].value)) };
    let name: Name | undefined;
    for (let index = 0; index < plain.length; index += 1) {
      const node = plain[index];
      if (isName(node) && (index === 0 || isOp(plain[index - 1], "."))) name = { text: node.value, property: index > 0, call: false, of: name && { text: name.text, property: name.property } };
      else if (isGroup(node, "(") && name) name = { ...name, call: true };
      else if (isGroup(node, "[") && name) {
        const key = node.items.length === 1 && node.items[0].kind === "text" ? node.items[0].value : undefined;
        if (key) name = { text: key, property: true, call: false };
      } else if (!isOp(node, ".")) return { op: "(…)" };
    }
    return name ? { name } : { op: "(…)" };
  };

  /** An expression, which and, or, not, if-else and commas divide. `effect`: it stands alone, so its place in the order matters. */
  const expression = (unit: CodeUnit, given: readonly Node[], place: Place = {}, effect = false): void => {
    const items = unwrapped(given);
    if (items.length === 0) return;
    let run: Node[] = [];
    let joined: string | undefined;
    let test = place.test;
    const flush = (tested: boolean | undefined, join?: string) => {
      if (run.length) piece(unit, run, { ...place, test: tested }, effect, [joined, join].filter((item): item is string => item !== undefined));
      run = [];
      joined = join;
    };
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      if (isOp(node, ",") || isOp(node, ":") || isOp(node, ":=") || isOp(node, ";")) {
        flush(test);
        joined = undefined;
      } else if (isName(node, "and") || isName(node, "or")) flush(test || isName(node, "and"), node.value);
      else if (isName(node, "if")) {
        // value if condition else other, and [x for x in rows if condition]
        flush(place.test);
        joined = undefined;
        test = true;
      } else if (isName(node, "else")) {
        flush(true);
        joined = undefined;
        test = place.test;
      } else if (isName(node, "for")) {
        flush(test);
        joined = undefined;
        test = undefined;
        while (index + 1 < items.length && !isName(items[index + 1], "in")) index += 1;
        index += 1;
      } else if (isName(node, "lambda")) {
        flush(test);
        while (index + 1 < items.length && !isOp(items[index + 1], ":")) index += 1;
      } else if (isName(node, "await") || isName(node, "yield") || isName(node, "async") || (isName(node, "from") && run.length === 0) || (isOp(node, "*") && run.length === 0) || (isOp(node, "**") && run.length === 0)) {
        // They say how a value is given, not what it is.
      } else run.push(node);
    }
    flush(test);
  };

  /** One part of it: a comparison, a calculation or a value. */
  const piece = (unit: CodeUnit, items: readonly Node[], place: Place, effect: boolean, joins: string[]): void => {
    const atoms = operands(items);
    const operators = atoms.flatMap((atom) => atom.op ?? []).filter((operator) => operator !== "(…)");
    const compares = operators.some((operator) => COMPARES.test(operator));
    const inner = unwrapped(isName(items[0], "not") ? items.slice(1) : items);
    const single = atoms.length === 1 ? atoms[0] : undefined;
    const grouped = inner.length === 1 && isGroup(inner[0], "(");
    if (compares || (place.test && !(single && (single.literal !== undefined || single.op)) && operators.length === 0)) {
      const word = single?.name && !single.name.call && PLAIN.test(single.name.text);
      // not (a or b): what is inside is read on its own.
      if (!word) add(unit, { kind: "condition", ...shown(items), line: items[0].line, atoms, joins });
      for (const atom of atoms) if (atom.literal) unit.literals.add(atom.literal.replace(/^"|"$/g, ""));
      values(unit, items, { test: grouped }, effect, false);
      return;
    }
    if (operators.some((operator) => CALCULATES.test(operator)) && atoms.length > 2 && !atoms.some((atom) => atom.literal?.startsWith('"'))) {
      add(unit, { kind: "calculation", ...shown(items), line: items[0].line, atoms });
      for (const atom of atoms) if (atom.literal) unit.literals.add(atom.literal);
      values(unit, items, {}, effect, false);
      return;
    }
    values(unit, items, place, effect, true, joins);
  };

  /** Every value of it: names with what is asked of them, literals and brackets. */
  const values = (unit: CodeUnit, items: readonly Node[], place: Place, effect: boolean, literals: boolean, joins: string[] = []): void => {
    const negative = isOp(items[0], "-") && items.length === 2;
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      if (node.kind === "op" || (isName(node) && KEYWORDS.has(node.value))) continue;
      let operand: Operand;
      if (node.kind === "name") {
        operand = { name: { text: node.value, property: false, call: false } };
        if (!PLAIN.test(node.value)) unit.refs.add(node.value);
      } else if (node.kind === "number" || node.kind === "text") {
        operand = { literal: node };
        const value = node.kind === "number" ? `${negative ? "-" : ""}${node.value}` : written(node.value);
        // "one".join(names): the text is asked something, and stays a text of its own.
        const context = items.length <= 2 ? place.context : undefined;
        if (value && literals) {
          add(unit, node.kind === "number" ? { kind: "number", text: value, line: node.line, context, joins } : { kind: "text", text: value, line: node.line, context, joins, number: place.number });
          unit.literals.add(value);
        } else if (value && node.kind === "text" && isOp(items[index + 1], ".")) add(unit, { kind: "text", text: value, line: node.line });
        for (const item of node.items) expression(unit, item.items);
      } else {
        operand = { inside: node };
        if (node.kind === "{" && split(node.items).some((part) => part.some((item) => isOp(item, ":")))) dictionary(unit, node, place);
        else if (node.kind === "[" || node.kind === "{") for (const part of node.items.some((item) => isName(item, "for")) ? [node.items] : split(node.items)) expression(unit, part, { context: place.context, query: place.query, table: place.table });
        else expression(unit, node.items, { ...place, test: place.test });
      }
      // Everything that is asked of it: order.items.filter(...)[0].
      let table: string | undefined;
      for (;;) {
        const next = items[index + 1];
        if (isOp(next, ".") && isName(items[index + 2])) {
          const text = items[index + 2].value;
          // Order.objects: the table is Order.
          if (/^(objects|_default_manager|_base_manager)$/.test(text) && operand.name) table = operand.name.text;
          if (isGroup(items[index + 3], "(") || place.passed) unit.uses.add(text);
          // services.orders.place(): orders is what the function is found through, as it is in orders.place().
          else if (isOp(items[index + 3], ".")) unit.refs.add(text);
          operand = { name: { text, property: true, call: false, of: operand.name && { text: operand.name.text, property: operand.name.property } } };
          index += 2;
        } else if (isGroup(next, "(")) {
          call(unit, operand, next, items[index], table, effect);
          operand = operand.name ? { name: { ...operand.name, call: true } } : { inside: next };
          index += 1;
        } else if (isGroup(next, "[")) {
          for (const part of split(next.items, ":")) expression(unit, part);
          const key = next.items.length === 1 && next.items[0].kind === "text" ? next.items[0].value : undefined;
          if (key) operand = { name: { text: key, property: true, call: false } };
          index += 1;
        } else break;
      }
    }
  };

  const call = (unit: CodeUnit, operand: Operand, list: Node, callee: Node, table: string | undefined, effect: boolean): void => {
    const name = operand.name?.text;
    const method = operand.name?.property === true;
    const direct = /^(objects|_default_manager|_base_manager)$/.test(operand.name?.of?.text ?? "");
    const parts = split(list.items);
    // rows.get(owner=user) asks the database; options.get("owner") and repositories.create(owner=user) do not.
    const from = operand.name?.of;
    const helper = from !== undefined && !from.property && imports.has(from.text) && !direct;
    const asks = name !== undefined && (SHORTCUT.test(name) || (method && (direct || table !== undefined || (!helper && (QUERY.test(name) || /^(get|create|update)$/.test(name) && parts.some((part) => isName(part[0]) && isOp(part[1], "=")))))));
    const number = parts.find((part) => part.length === 1 && part[0].kind === "number")?.[0];
    const query = asks ? name : name === "Q" ? "Q" : undefined;
    // A comprehension is one argument, however many commas its parts have.
    for (const [index, part] of (list.items.some((node) => isName(node, "for")) && !parts.every((item) => isOp(item[1], "=")) ? [list.items] : parts).entries()) {
      if (isName(part[0]) && isOp(part[1], "=")) {
        const key = part[0].value;
        const value = unwrapped(part.slice(2));
        const plain = constant(value);
        unit.keys.add(key);
        if (query) add(unit, { kind: "field", text: `${query}.${key}`, line: part[0].line, value: plain, table });
        else if (plain && plain !== "None") add(unit, { kind: "field", text: key, line: part[0].line, value: plain });
        // Order(owner=user), sorted(rows, key=...): a literal is a fact of its own.
        else if (name && /^([A-Z]|(sorted|sort|min|max)$)/.test(name) && !isLiteralValue(value)) add(unit, { kind: "field", text: `${name}.${key}`, line: part[0].line, value: plain });
        expression(unit, value, { context: key, passed: true, number: number?.value, ...(query && value.length === 1 && isGroup(value[0], "{") ? { query: key, table } : {}) });
      } else if (isOp(part[0], "**")) {
        if (query) unit.open.add(query);
        else if (name) unit.open.add(name);
        expression(unit, part.slice(1), {}, false);
      } else if (query && part.length === 1 && part[0].kind === "text" && query !== "Q") {
        // order_by("-created_at") and select_related("customer") name fields.
        add(unit, { kind: "field", text: `${query}.${part[0].value}`, line: part[0].line, table });
        unit.keys.add(part[0].value);
      } else {
        // setdefault("is_staff", False): what is turned on or off, and by which name.
        const plain = part.length === 1 && isName(part[0]) && /^(True|False)$/.test(part[0].value) ? part[0].value : undefined;
        const first = parts[0].length === 1 && parts[0][0].kind === "text" ? parts[0][0].value : undefined;
        if (plain) add(unit, { kind: "field", text: first && index > 0 ? first.replace(/\./g, " ") : `${name ?? ""}()`, line: part[0].line, value: plain });
        expression(unit, part, { context: name && name !== "super" ? `${name}#${index}` : undefined, passed: true, number: number?.value });
      }
    }
    if (!name || name === "super" || name === "cast") return;
    // A call of a parameter, fn(), says nothing: its name is the author's choice.
    if (!method && !imports.has(name) && !BUILTIN.test(name) && !defined.has(name)) return;
    if (asks) add(unit, { kind: "query", text: `${direct ? table : ""}.${name}`, line: callee.line, effect: effect || undefined });
    else add(unit, { kind: "call", text: told(name, from), line: callee.line, effect: effect || undefined });
  };

  /** The name of a function, with its module where that says what it does, however it was imported. */
  const told = (name: string, from: { text: string; property: boolean } | undefined): string => {
    // import datetime as dt, then dt.datetime.now()
    if (from?.property) return from.text === "datetime" ? `datetime.${name}` : name;
    const [module, there] = (imports.get(from?.text ?? name) ?? ":").split(":");
    const origin = from && there ? there : module.split(".").pop()!;
    return TELLING.test(origin) ? `${origin}.${from ? name : there}` : name;
  };

  /** A dictionary: its values, and its keys as names. */
  const dictionary = (unit: CodeUnit, group: Node, place: Place): void => {
    for (const part of split(group.items)) {
      const colon = part.findIndex((node) => isOp(node, ":"));
      if (colon < 0) {
        expression(unit, part);
        continue;
      }
      const key = colon === 1 && /^(name|text|number)$/.test(part[0].kind) ? part[0].value : undefined;
      const value = unwrapped(part.slice(colon + 1));
      const plain = value.length === 1 && isName(value[0]) && PLAIN.test(value[0].value) ? value[0].value : undefined;
      if (key === undefined) expression(unit, part.slice(0, colon));
      else {
        unit.keys.add(key);
        if (place.query) add(unit, { kind: "field", text: `${place.query}.${key}`, line: part[0].line, value: plain, table: place.table });
        else if (plain && plain !== "None") add(unit, { kind: "field", text: key, line: part[0].line, value: plain });
        else if (!plain && part[0].kind === "text" && !isLiteralValue(value) && !place.passed) add(unit, { kind: "field", text: key.replace(/\./g, " "), line: part[0].line });
        // { "open": list_open }: a function that is chosen by its name.
        if (isName(part[0])) unit.refs.add(part[0].value);
      }
      expression(unit, value, { context: key, passed: true });
    }
  };

  block(own, statements);
  // choice(rows) reads the same whichever module it is from.
  for (const unit of units) {
    const modules = new Set(unit.facts.filter((fact) => fact.kind === "call" && TELLING.test(fact.text.split(".")[0]) && fact.text.includes(".")).map((fact) => fact.text));
    if (modules.size) unit.body += ` ; ${[...modules].sort().join(" ")}`;
  }
  return own.facts.length ? [...units, own] : units;
}

/* ------------------------------------------------- what belongs together */

/**
 * Gives every import the place of the file it is from, which one file alone
 * cannot say, and pairs the methods and attributes of a class by the class's
 * name: every view has a get, and every model a status.
 */
export function connectPython(old: readonly CodeUnit[], now: readonly CodeUnit[], before: ReadonlyMap<string, string>, after: ReadonlySet<string>): void {
  for (const [units, files] of [[old, new Set(before.keys())], [now, after]] as const) {
    const modules = new Modules(files);
    const done = new Set<Map<string, string>>();
    for (const { imports, file } of units) {
      if (done.has(imports)) continue;
      done.add(imports);
      for (const [local, from] of imports) {
        const [module, name] = from.split(":");
        const target = modules.target(file, { module, name: name || undefined });
        // As a relative path to it, which is what the comparison reads.
        imports.set(local, target ? `./${"../".repeat(file.split("/").length - 1)}${target.file}` : module);
      }
    }
  }
  goneAttributes(old, now);
  const full = (unit: CodeUnit) => (unit.parent || unit.kind === "class" ? unit.label : undefined);
  const count = (units: readonly CodeUnit[]) => {
    const found = new Map<string, number>();
    for (const unit of units) if (full(unit)) found.set(full(unit)!, (found.get(full(unit)!) ?? 0) + 1);
    return found;
  };
  const [left, right] = [count(old), count(now)];
  for (const unit of [...old, ...now]) {
    const name = full(unit);
    if (name && left.get(name) === 1 && right.get(name) === 1) unit.route = name;
  }
}

/** What Django REST framework asks when a class has a method in the place of an attribute. */
const methodsFor = (name: string) => [name, `get_${name}`, `get_${name.replace(/_classes$/, "s")}`, ...(name === "authentication_classes" ? ["get_authenticators"] : [])];

/**
 * permission_classes = [IsOwner] that one class lost is easily taken for the
 * same line of another class. A class that is still there must have each
 * attribute it had: itself, from a base class of the project, or as a method.
 */
function goneAttributes(old: readonly CodeUnit[], now: readonly CodeUnit[]): void {
  const classes = (units: readonly CodeUnit[]) => {
    const found = new Map<string, CodeUnit[]>();
    for (const unit of units) if (unit.kind === "class") found.set(unit.label, [...(found.get(unit.label) ?? []), unit]);
    return found;
  };
  const members = new Map<CodeUnit, Set<string>>();
  for (const { parent, name } of now) if (parent?.kind === "class") members.set(parent, (members.get(parent) ?? new Set()).add(name));
  const [before, after] = [classes(old), classes(now)];
  const has = (unit: CodeUnit, names: readonly string[], seen: readonly CodeUnit[] = []): boolean => names.some((name) => members.get(unit)?.has(name))
    || unit.facts.some((fact) => fact.guard && (after.get(fact.text) ?? []).some((base) => !seen.includes(base) && has(base, names, [...seen, unit])));
  for (const unit of old) {
    const { parent } = unit;
    const next = parent?.kind === "class" && before.get(parent.label)?.length === 1 && after.get(parent.label)?.length === 1 ? after.get(parent.label)![0] : undefined;
    if (unit.kind !== "value" || !next || has(next, methodsFor(unit.name))) continue;
    const value = unit.body.slice(unit.body.indexOf(` ${unit.name} = `) + unit.name.length + 4);
    parent!.facts.push({ kind: "field", text: `${unit.name} of ${parent!.label.replace(/\./g, " ")}`, value, file: unit.file, line: unit.line });
    unit.facts = [];
  }
}
