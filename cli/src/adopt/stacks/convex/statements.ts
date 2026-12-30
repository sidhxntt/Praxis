import type { Tree } from "../../../lifecycle/tree";
import { LogicDifference, LogicFunction, LogicPlace, LogicReport, rank, shownCode, shownVersions } from "../../logic";
import { breaks, isGroup, isName, isOp, Node, parse, withoutTypes } from "../../logicTypescript";

/*
 * Moving a Convex function takes its body to a handler.ts as it is, so every
 * statement of the old code must be somewhere in the new, word for word. This
 * looks for each of them. It finds what the comparison by facts (logic.ts)
 * cannot, because that knows no Convex: another index, table or field in a
 * query, a value that is wrapped in a call or comes from another object, a new
 * rule in a Zod validator. For reading, as that one: it stops nothing.
 */

interface Statement extends LogicPlace {
  /** To compare: tokens, without types, formatting and what a move changes. */
  tokens: string[];
  key: string;
  /** As it is in the code. */
  shown: string;
  last: number;
  /** A field of an object: its place says nothing. */
  field: boolean;
}

interface Part {
  /** The function, or the constant at a file's level. */
  name: string;
  file: string;
  line: number;
  statements: Statement[];
}

const FUNCTION = "ƒ";
const CLOSE: Readonly<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
const CONTINUES = /^(else|catch|finally)$/;
/** An object with this many fields is read field by field. The number says nothing about lines, which a formatter changes. */
const LARGE = 4;

/** Every statement of a file, by the function it is in. A callback with a block of its own belongs to the function around it. */
function partsOf(file: string, source: string): Part[] {
  const parts: Part[] = [];
  const written = parse(source);
  const all = withoutTypes(written);
  /** import { list as listTools }: the code says list. */
  const aliases = new Map<string, string>();
  written.forEach((node, index) => {
    if (isGroup(node, "{") && isName(written[index + 1], "from") && !isName(written[index - 1], "export")) for (const item of split(node.items)) if (item.length === 3 && isName(item[1], "as")) aliases.set(item[2].value, item[0].value);
  });

  /** The function at `at` in some items: its body, and the index after it. */
  const functionAt = (items: readonly Node[], at: number): { block?: Node; value?: Node[]; list: Node; end: number } | undefined => {
    let index = at;
    if (isName(items[index], "async") && !isOp(items[index + 1], "=>")) index += 1;
    if (isName(items[index], "function")) {
      index += 1;
      if (isOp(items[index], "*")) index += 1;
      if (isName(items[index])) index += 1;
    } else if (isOp(items[index + 1], "=>")) {
      const body = items[index + 2];
      if (isGroup(body, "{")) return { block: body, list: items[index], end: index + 3 };
      let end = index + 2;
      while (end < items.length && !isOp(items[end], ",") && !isOp(items[end], ";")) end += 1;
      return { value: items.slice(index + 2, end), list: items[index], end };
    }
    return index > at && isGroup(items[index], "(") && isGroup(items[index + 1], "{") ? { block: items[index + 1], list: items[index], end: index + 2 } : undefined;
  };

  const add = (part: Part, tokens: string[], nodes: readonly Node[], field = false) => {
    if (tokens.length === 0) return;
    const [first, last] = [nodes[0], nodes[nodes.length - 1]];
    const text = source.slice(first.start, last.end);
    part.statements.push({ tokens, key: tokens.join(" "), shown: text.replace(/\s+/g, " "), file, line: first.line, last: first.line + text.split("\n").length - 1, field });
  };

  /** Defaults decide something; the names of parameters do not. */
  const defaults = (part: Part, list: Node | undefined): void => {
    if (!list || !isGroup(list)) return;
    for (const item of split(list.items)) {
      const equals = item.findIndex((node) => isOp(node, "="));
      const pattern = item.find((node) => isGroup(node));
      if (pattern && (equals < 0 || item.indexOf(pattern) < equals)) defaults(part, pattern);
      if (equals > 0) add(part, expression(part, item), item);
    }
  };

  const body = (part: Part, { block, value, list }: { block?: Node; value?: Node[]; list: Node }): void => {
    defaults(part, list);
    if (block) statements(part, block.items);
    else if (value?.length) add(part, ["return", ...expression(part, isName(value[0], "await") ? value.slice(1) : value)], value);
  };

  /** The tokens of an expression. The bodies of functions in it become statements of their own. */
  const expression = (part: Part, items: readonly Node[], large = LARGE, handler = false): string[] => {
    const tokens: string[] = [];
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      const before = items[index - 1];
      const found = isOp(before, ".") || isOp(before, "?.") ? undefined : functionAt(items, index);
      // q => q.eq("ownerId", ownerId) stays in the query it is a part of; query(async (ctx) => ...) is a handler.
      if (found && (found.block || handler || isOp(before, "=") || (isOp(before, ":") && index === 2))) {
        body(part, found);
        tokens.push(FUNCTION);
        index = found.end - 1;
      } else if (isGroup(node, "`")) {
        tokens.push(JSON.stringify(node.value), ...node.items.flatMap((item) => ["${", ...expression(part, item.items), "}"]));
      } else if (isGroup(node, "(") && isOp(items[index + 1], "=>") && node.items.length === 1 && isName(node.items[0])) tokens.push(node.items[0].value);
      else if (isGroup(node, "{")) {
        const fields = split(node.items);
        tokens.push("{");
        if (fields.length < large) for (const item of fields) tokens.push(...property(part, item), ",");
        else for (const item of fields) add(part, property(part, item), item, true);
        tokens.push("}");
      } else if (isGroup(node, "(") && index === items.length - 1 && (index === 0 || isOp(before, "=") || isName(before, "return"))) {
        // Brackets around the whole of it are a formatter's.
        tokens.push(...expression(part, node.items));
      } else if (isGroup(node)) {
        tokens.push(node.kind);
        // Every table is one of its own, however many there are.
        const each = isName(before, "defineSchema") ? 1 : LARGE;
        const given = split(node.items);
        const only = given.length === 1 && isName(before) && !isOp(items[index - 2], ".");
        for (const item of given) tokens.push(...expression(part, item, each, only), ",");
        // One value in brackets, or the arguments of a call, whatever comma ends them.
        if (tokens[tokens.length - 1] === ",") tokens.pop();
        tokens.push(CLOSE[node.kind]);
      } else tokens.push(node.kind === "text" && !isOp(items[index + 1], ":") ? JSON.stringify(node.value) : (node.kind === "name" && !isOp(before, ".") && !isOp(before, "?.") && !isOp(items[index + 1], ":") && aliases.get(node.value)) || node.value);
    }
    return tokens;
  };

  const property = (part: Part, item: readonly Node[]): string[] => {
    // { id } is { id: id }, and handler: removeMessage is a function all the same.
    if (item.length === 1 && isName(item[0])) return [item[0].value, ":", aliases.get(item[0].value) ?? item[0].value];
    if (item.length === 3 && isName(item[0], "handler") && isName(item[2])) return ["handler", ":", FUNCTION];
    // handler(ctx, args) { ... }
    const start = isName(item[0], "async") && item.length > 1 ? 1 : 0;
    if (isName(item[start]) && isGroup(item[start + 1], "(") && isGroup(item[start + 2], "{")) {
      body(part, { block: item[start + 2], list: item[start + 1] });
      return [item[start].value, ":", FUNCTION];
    }
    return expression(part, item);
  };

  const statement = (part: Part, given: readonly Node[]): void => {
    let items = given;
    while (isName(items[0], "export") || isName(items[0], "default") || isName(items[0], "declare")) items = items.slice(1);
    if (items.length === 0 || isName(items[0], "import") || isGroup(items[0], "{") || isOp(items[0], "*") || isName(items[0], "type") || isName(items[0], "interface") || (isName(items[0], "from") && items[1]?.kind === "text")) {
      if (isGroup(items[0], "{") && items === given) statements(part, items[0].items);
      return;
    }
    // if (...) and what it does are two statements, wherever the line ends.
    if (isName(items[0], "else") || isName(items[0], "try") || isName(items[0], "do")) {
      add(part, [items[0].value], items.slice(0, 1));
      statement(part, items.slice(1));
      return;
    }
    if (isName(items[0]) && /^(if|for|while|switch|catch|finally)$/.test(items[0].value)) {
      const at = items.findIndex((node, index) => index > 0 && isGroup(node, "("));
      const end = at > 0 && at <= 2 ? at + 1 : 1;
      add(part, expression(part, items.slice(0, end)), items.slice(0, end));
      let rest = items.slice(end);
      if (isGroup(rest[0], "{")) {
        statements(part, rest[0].items);
        rest = rest.slice(1);
      }
      if (rest.length) statement(part, rest);
      return;
    }
    const declared = functionAt(items, 0);
    if (declared) return body(part, declared);
    const isClass = items.findIndex((node) => isName(node, "class"));
    if (isClass >= 0 && isClass < 3 && isGroup(items[items.length - 1], "{")) {
      members(part, items[items.length - 1].items);
      return;
    }
    const start = isName(items[0]) && /^(const|let|var)$/.test(items[0].value) ? 1 : 0;
    const value = start && isOp(items[2], "=") ? functionAt(items, 3) : undefined;
    if (value && value.end === items.length) return body(part, value);
    const awaited = isName(items[0], "return") && isName(items[1], "await");
    add(part, expression(part, awaited ? [items[0], ...items.slice(2)] : items.slice(start)), items);
  };

  /** Methods and fields of a class. */
  const members = (part: Part, items: readonly Node[]): void => {
    for (let index = 0; index < items.length; index += 1) {
      if (isGroup(items[index], "(") && isGroup(items[index + 1], "{")) {
        body(part, { block: items[index + 1], list: items[index] });
        index += 1;
      } else if (isOp(items[index], "=")) {
        let end = index + 1;
        while (end < items.length && !isOp(items[end], ";") && !(end > index + 1 && breaks(items[end - 1], items[end]))) end += 1;
        add(part, expression(part, items.slice(index - 1, end)), items.slice(index - 1, end));
        index = end;
      }
    }
  };

  const cut = (items: readonly Node[]): Node[][] => {
    const all: Node[][] = [[]];
    items.forEach((node, index) => {
      if (isOp(node, ";")) all.push([]);
      else {
        // A brace on a line of its own opens the function above it: the type of what it returns was there.
        if (breaks(items[index - 1], node) && !isGroup(node, "{") && !(isName(node) && CONTINUES.test(node.value))) all.push([]);
        all[all.length - 1].push(node);
      }
    });
    return all.filter((item) => item.length > 0);
  };
  const statements = (part: Part, items: readonly Node[]): void => cut(items).forEach((item) => statement(part, item));

  for (const items of cut(all)) {
    const named = items.findIndex((node) => isName(node) && /^(const|let|var|function|class)$/.test(node.value));
    const name = named >= 0 && named < 4 ? items.slice(named + 1).find((node) => isName(node))?.value : items.slice(0, 2).find((node) => isName(node, "default"))?.value;
    const part: Part = { name: name ?? "", file, line: items[0].line, statements: [] };
    statement(part, items);
    if (part.statements.length) parts.push(part);
  }
  return parts;
}

function split(items: readonly Node[]): Node[][] {
  const parts: Node[][] = [[]];
  for (const item of items) {
    if (isOp(item, ",")) parts.push([]);
    else parts[parts.length - 1].push(item);
  }
  return parts.filter((part) => part.length > 0);
}

/* -------------------------------------------------------------- comparing */

/** What a name may be read from in one version and not in the other: args.id where the new function takes { id }. */
const SOURCES = new Set(["ctx", "args"]);
const isWord = (token: string | undefined): boolean => token !== undefined && /^[A-Za-z_$][\w$]*$/.test(token);

/** Compares two statements token by token, with the renames a move brings. */
function sameStatement(old: readonly string[], now: readonly string[], renamed: (before: string, after: string) => boolean): boolean {
  let [left, right] = [0, 0];
  const skip = (tokens: readonly string[], at: number, wanted: string | undefined): number => {
    if (tokens[at + 1] !== "." || tokens[at - 1] === ".") return at;
    if (SOURCES.has(tokens[at]) && tokens[at + 2] === wanted) return at + 2;
    // Convex's typed env has the same values as process.env.
    return tokens[at] === "process" && tokens[at + 2] === "env" && wanted === "env" ? at + 2 : at;
  };
  while (left < old.length && right < now.length) {
    if (old[left] !== now[right]) {
      const [nextLeft, nextRight] = [skip(old, left, now[right]), skip(now, right, old[left])];
      if (nextLeft !== left) left = nextLeft;
      else if (nextRight !== right) right = nextRight;
      else {
        const named = isWord(old[left]) && isWord(now[right]) && old[left - 1] !== "." && now[right - 1] !== "." && old[left + 1] !== ":" && now[right + 1] !== ":";
        if (!named || !renamed(old[left], now[right])) return false;
      }
    }
    left += 1;
    right += 1;
  }
  return left === old.length && right === now.length;
}

/** How much two statements have in common, 0 to 1. */
function likeness(left: Statement, right: Statement): number {
  const [mine, theirs] = [left.tokens.length, right.tokens.length];
  // Not worth counting: too different in length to be half alike.
  if (Math.min(mine, theirs) * 3 < Math.max(mine, theirs)) return 0;
  const rest = new Map<string, number>();
  for (const token of right.tokens) rest.set(token, (rest.get(token) ?? 0) + 1);
  let shared = 0;
  for (const token of left.tokens) {
    const there = rest.get(token) ?? 0;
    if (there > 0) shared += 1;
    rest.set(token, there - 1);
  }
  // LIMIT = 5 is what became of LIMIT = 4, not of MOST = 5.
  const named = isWord(left.tokens[0]) && /^[=:]$/.test(left.tokens[1] ?? "") && left.tokens[0] === right.tokens[0] && left.tokens[1] === right.tokens[1];
  return (2 * shared) / (mine + theirs) + (named ? 1 : 0);
}

const count = (part: Part, key: string) => part.statements.filter((item) => item.key === key).length;

/** Two functions with one name and the same code are one function that was written twice. */
function distinct(parts: readonly Part[]): Part[] {
  const seen = new Set<string>();
  return parts.filter((part) => {
    const body = `${part.name}\n${part.statements.map((item) => item.key).join("\n")}`;
    return !part.name || (!seen.has(body) && seen.add(body));
  });
}

type Found = { owner: Part; before: Statement | null; after: Statement | null; order?: boolean };

function compareParts(before: readonly Part[], after: readonly Part[], known: ReadonlySet<string>): Found[] {
  const names = (parts: readonly Part[]) => new Set(parts.flatMap((part) => [part.name, ...part.statements.flatMap((item) => item.tokens.filter(isWord))]));
  const [oldNames, newNames] = [names(before), names(after)];
  const renamed = (left: string, right: string) => !newNames.has(left) && !oldNames.has(right);
  const oldFunctions = new Set(before.map((part) => part.name));
  const newFunctions = new Set(after.map((part) => part.name).filter((name) => name && !oldFunctions.has(name)));

  const tally = (parts: readonly Part[]) => {
    const all = new Map<string, Array<{ part: Part; statement: Statement }>>();
    for (const part of parts) for (const statement of part.statements) all.set(statement.key, [...(all.get(statement.key) ?? []), { part, statement }]);
    return all;
  };
  const [old, now] = [tally(before), tally(after)];
  /** The function on the other side that has most of the same code. */
  const counterparts = new Map<Part, Part | undefined>();
  const counterpart = (part: Part, other: ReadonlyMap<string, Array<{ part: Part }>>): Part | undefined => {
    if (counterparts.has(part)) return counterparts.get(part);
    const scores = new Map<Part, number>();
    for (const item of part.statements) {
      const places = other.get(item.key) ?? [];
      for (const place of new Set(places.map((entry) => entry.part))) scores.set(place, (scores.get(place) ?? 0) + 1 / places.length);
    }
    const best = [...scores].sort((left, right) => right[1] - left[1] || Number(right[0].name === part.name) - Number(left[0].name === part.name))[0]?.[0];
    counterparts.set(part, best);
    return best;
  };
  /** Statements one side has more often than the other, from the functions whose counterpart lacks them. */
  const surplus = (mine: typeof old, theirs: typeof old) => [...mine].flatMap(([key, places]) => {
    const extra = places.length - (theirs.get(key)?.length ?? 0);
    if (extra <= 0) return [];
    const lacking = (part: Part) => {
      const other = counterpart(part, theirs);
      return other ? count(part, key) - count(other, key) : 1;
    };
    return [...places].sort((left, right) => lacking(right.part) - lacking(left.part)).slice(0, extra);
  });

  let gone = surplus(old, now);
  let fresh = surplus(now, old).filter(({ statement }) => !known.has(statement.key));
  const found: Found[] = [];
  /** A statement with the names it has now, as it was written before. */
  const written = new Map<string, string>();
  const pair = (score: (left: Statement, right: Statement) => number, least: number, keep: boolean) => {
    const pairs = gone.flatMap((left) => fresh.map((right) => ({ left, right, score: score(left.statement, right.statement) }))).filter((item) => item.score >= least).sort((left, right) => right.score - left.score);
    const used = new Set<object>();
    for (const { left, right } of pairs) {
      if (used.has(left) || used.has(right)) continue;
      used.add(left).add(right);
      if (keep) found.push({ owner: left.part, before: left.statement, after: right.statement });
      else written.set(right.statement.key, left.statement.key);
    }
    [gone, fresh] = [gone.filter((item) => !used.has(item)), fresh.filter((item) => !used.has(item))];
  };
  pair((left, right) => Number(sameStatement(left.tokens, right.tokens, renamed)), 1, false);
  // Calls that a split adds: return removeMessage(ctx, args). Not one that takes from the caller what the builder gave: args.userId for ctx.userId.
  const given = new Set(before.flatMap((part) => part.statements.flatMap(({ tokens }) => tokens.filter((_token, index) => tokens[index - 1] === "." && tokens[index - 2] === "ctx"))));
  const fromCaller = (tokens: readonly string[]) => tokens.some((token, index) => given.has(token) && tokens[index - 1] === "." && tokens[index - 2] === "args");
  fresh = fresh.filter(({ statement: { tokens } }) => fromCaller(tokens) || !isWiring(tokens, newFunctions));
  pair(likeness, 0.6, true);
  for (const { part, statement } of gone) found.push({ owner: part, before: statement, after: null });
  for (const { part, statement } of fresh) found.push({ owner: part, before: null, after: statement });

  // Two statements that both functions have once, in another order. The place of a field says nothing.
  const as = (item: Statement) => written.get(item.key) ?? item.key;
  for (const part of before) {
    const other = counterpart(part, now);
    if (!other) continue;
    const once = ({ statements }: Part) => statements.filter((item) => !item.field && statements.filter((same) => as(same) === as(item)).length === 1);
    const [mine, theirs] = [once(part), once(other)];
    const left = mine.filter((item) => theirs.some((same) => as(same) === as(item)));
    const right = theirs.filter((item) => mine.some((same) => as(same) === as(item)));
    const at = left.findIndex((item, index) => as(item) !== as(right[index]));
    if (at >= 0) found.push({ owner: part, before: left[at], after: right[at], order: true });
  }
  return found;
}

/** return f(ctx, args), const rows = await f(ctx.db, id): f is new, and is given names only. */
function isWiring(tokens: readonly string[], functions: ReadonlySet<string>): boolean {
  const text = tokens.join(" ").replace(/^return /, "").replace(/^(?:[\w$]+|\{[^={}]*\}|\[[^=[\]]*\]) = /, "").replace(/^await /, "");
  const call = /^([\w$]+) \( ?(.*?) ?\)$/.exec(text);
  return call !== null && functions.has(call[1]) && /^[\w$ .,:{}]*$/.test(call[2]);
}

/** Adds what the statements show to the list of the comparison by facts, and takes out what is Praxis's own code in another format. */
export function withStatements(report: LogicReport, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>, foundation: Tree, isCode: (file: string) => boolean): LogicReport {
  const unread = new Set(report.unread);
  const read = (files: ReadonlyMap<string, string>) => [...files].flatMap(([file, text]) => {
    try {
      return partsOf(file, text);
    } catch {
      unread.add(file);
      return [];
    }
  });
  const known = new Set(read(new Map([...foundation].filter(([file]) => isCode(file)).map(([file, { contents }]) => [file, contents.toString("utf8")]))).flatMap((part) => part.statements.map((item) => item.key)));
  const [old, now] = [read(before), read(after)];
  const own = now.flatMap((part) => part.statements).filter((item) => known.has(item.key));
  const isOwn = ({ file, line }: LogicPlace) => own.some((item) => item.file === file && item.line <= line && line <= item.last);
  const functions = report.functions
    .map((item): LogicFunction => ({ ...item, differences: item.differences.filter((difference) => difference.before !== null || !isOwn(difference)) }))
    .filter((item) => item.differences.length > 0);

  const listed = (place: Statement) => functions.some((item) => item.differences.some(({ file, line }) => file === place.file && place.line <= line && line <= place.last));
  for (const { owner, before: was, after: is, order } of compareParts(distinct(old), distinct(now), known)) {
    if ((was && listed(was)) || (is && listed(is))) continue;
    const [left, right] = was && is ? shownVersions(was.shown, is.shown) : [was && shownCode(was.shown), is && shownCode(is.shown)];
    const difference: LogicDifference = { kind: order ? "order" : "statement", before: left, after: right, file: (is ?? was)!.file, line: (is ?? was)!.line, elsewhere: null };
    const name = owner.name || "the code outside its functions";
    const place = { file: owner.file, line: owner.line };
    const same = functions.find((item) => { const at = was ? item.before : item.after; return at?.file === place.file && at.line === place.line; });
    if (same) same.differences.push(difference);
    else functions.push({ name, before: was ? place : null, after: was ? (is ? { file: is.file, line: is.line } : null) : place, differences: [difference] });
  }
  for (const item of functions) item.differences.sort((left, right) => rank(left) - rank(right) || left.line - right.line);
  const touched = new Set(functions.filter((item) => item.before).map((item) => `${item.before!.file}:${item.before!.line}`)).size;
  return { ...report, unread: [...unread], functions, moved: Math.max(0, Math.min(report.moved, report.compared - report.same - touched)) };
}
