import path from "node:path";

/*
 * What stage 3 did to the business logic. Moving and splitting files is the
 * work of that stage; changing a condition, a calculation, a query or a message
 * is not. This compares the code the adoption started from with the code now,
 * wherever each function lives, and lists what a person should look at. It is
 * for reading, never a reason to stop: splitting a handler changes code by
 * necessity.
 *
 * Nothing here knows a language or a framework. A reader (logicTypescript.ts)
 * gives the functions of a file and the facts in each; the caller says which
 * functions belong together where a name cannot, such as the handlers of a route.
 */

export type FactKind = "condition" | "calculation" | "query" | "field" | "number" | "text" | "result" | "call";

/** A name in an expression, without what it was read from: price for order.price. */
export interface Name {
  text: string;
  /** Read from something, so it is not a name the author of this function chose. */
  property: boolean;
  call: boolean;
  of?: { text: string; property: boolean };
}

/** One part of a condition or a calculation. */
export interface Atom {
  op?: string;
  literal?: string;
  name?: Name;
}

/** One thing a function does that has a meaning of its own. */
export interface Fact {
  kind: FactKind;
  /** Two facts of the same kind and text are the same. */
  text: string;
  /** As it is in the code, when that differs. */
  shown?: string;
  file: string;
  line: number;
  /** condition, calculation: its parts, to know it again after a rename. */
  atoms?: Atom[];
  /** condition, number, text: the &&, || and ?? beside it. */
  joins?: string[];
  /** number, text: the key or the call it is given to. */
  context?: string;
  /** text: the number beside it, such as the status of an error. */
  number?: string;
  /** field: true or false, when the code says so. */
  value?: string;
  /** field: the table that is asked, when the code says so there. */
  table?: string;
  /** call: it stands alone or is awaited, so its place in the order matters. */
  effect?: boolean;
  /** call: it stands before the handler of a route and decides who gets there. */
  guard?: boolean;
  /** condition of an if: what follows leaves the function or the loop. */
  stops?: boolean;
}

export interface CodeUnit {
  kind: "function" | "class" | "value" | "file";
  /** "" when it has none, such as the handler of a route. */
  name: string;
  /** The request it answers, "GET /orders/:id": two functions with the same one belong together. */
  route?: string;
  label: string;
  file: string;
  line: number;
  /** A method or a field of an object: it is called as something.name. */
  member?: boolean;
  /** The function or class it is written in. */
  parent?: CodeUnit;
  /** Its code without comments, types and formatting. */
  body: string;
  /** Its own, without those of the functions inside it. */
  facts: Fact[];
  /** Every name it uses. */
  refs: Set<string>;
  /** Every method it calls. */
  uses: Set<string>;
  /** Names of the fields of the objects it writes. */
  keys: Set<string>;
  /** Parts of a query whose fields are not all written out: data: input, where: { ...filter }. */
  open: Set<string>;
  /** Numbers and texts, also those inside a condition. */
  literals: Set<string>;
  /** The file's imports: name to where it comes from. */
  imports: Map<string, string>;
}

export const newUnit = (given: Pick<CodeUnit, "kind" | "name" | "label" | "file" | "line" | "parent" | "member">): CodeUnit =>
  ({ ...given, body: "", facts: [], refs: new Set(), uses: new Set(), keys: new Set(), open: new Set(), literals: new Set(), imports: new Map() });

export interface LogicPlace {
  file: string;
  line: number;
}

export interface LogicDifference {
  kind: FactKind | "order" | "function" | "statement";
  /** The code before; null when it is new. */
  before: string | null;
  /** The code now; null when this function no longer has it. */
  after: string | null;
  /** Where to look: the new code when there is some, else the old. */
  file: string;
  line: number;
  /** A place this function does not reach that has the same code as what is gone. */
  elsewhere: LogicPlace | null;
}

export interface LogicFunction {
  name: string;
  /** Null for a function that was not there. */
  before: LogicPlace | null;
  /** Null when no function of the new code is its successor. */
  after: LogicPlace | null;
  differences: LogicDifference[];
}

export interface LogicReport {
  /** Functions of the code the adoption started from. */
  compared: number;
  /** Of those, the ones with the same code, wherever it is now. */
  same: number;
  /** Those that were split, joined or wired another way, with nothing they did found missing. */
  moved: number;
  /** What to read: what a function did that was not found, and what is new. */
  functions: LogicFunction[];
  /** Files that could not be read. */
  unread: string[];
}

export interface LogicInput {
  before: readonly CodeUnit[];
  after: readonly CodeUnit[];
  /** Code Praxis writes for every project: that it is there says nothing. */
  known: readonly CodeUnit[];
  unread?: readonly string[];
}

const folder = (file: string) => file.slice(0, file.lastIndexOf("/") + 1);
/** The folder an import of this file is about, "" for a package. */
const imported = (unit: CodeUnit, from: string) => (from.startsWith(".") ? folder(path.posix.join(folder(unit.file), from)) : "");
const key = (fact: Fact) => `${fact.kind} ${fact.text}`;
const once = (facts: readonly Fact[]) => new Map(facts.map((fact) => [key(fact), fact])).values();
const isLiteral = (fact: Fact) => fact.kind === "number" || fact.kind === "text";
/** Joined to what is beside them by another operator. */
const swapped = (fact: Fact, item: Fact) => Boolean(fact.joins?.length && item.joins?.length && !item.joins.some((join) => fact.joins!.includes(join)));
const place = ({ file, line }: LogicPlace): LogicPlace => ({ file, line });

/** Which functions a function reaches, by their names. */
class Reach {
  private readonly named = new Map<string, CodeUnit[]>();
  private readonly found = new Map<CodeUnit, Set<CodeUnit>>();
  private readonly pools = new Map<CodeUnit, Pool>();

  constructor(units: readonly CodeUnit[]) {
    for (const unit of units) if (unit.name) this.named.set(unit.name, [...(this.named.get(unit.name) ?? []), unit]);
  }

  has(name: string): boolean {
    return this.named.has(name);
  }

  /** The function and those it calls, directly or not. */
  calls(unit: CodeUnit): Set<CodeUnit> {
    if (!this.found.has(unit)) this.found.set(unit, this.follow(unit));
    return this.found.get(unit)!;
  }

  /** The same, without going into some functions. */
  follow(unit: CodeUnit, not: ReadonlySet<CodeUnit> = new Set()): Set<CodeUnit> {
    const reached = new Set<CodeUnit>();
    const open = [unit];
    while (open.length) {
      const next = open.pop()!;
      if (reached.has(next) || (next !== unit && not.has(next))) continue;
      reached.add(next);
      for (const name of next.refs) open.push(...this.plain(next, name));
      for (const name of next.uses) open.push(...this.methods(next, name));
    }
    return reached;
  }

  /** What those do. */
  pool(unit: CodeUnit): Pool {
    if (!this.pools.has(unit)) this.pools.set(unit, new Pool(around(this.calls(unit))));
    return this.pools.get(unit)!;
  }

  /** What a name stands for: something of the same file, or what the file imports. */
  private plain(unit: CodeUnit, name: string): CodeUnit[] {
    const all = (this.named.get(name) ?? []).filter((item) => !item.member);
    const own = all.filter((item) => item.file === unit.file);
    if (own.length || !unit.imports.has(name)) return own;
    const near = all.filter((item) => folder(item.file) === imported(unit, unit.imports.get(name)!));
    return near.length ? near : all;
  }

  /** What a method can be without types: one of the same folder, else one of a folder the file imports from. */
  private methods(unit: CodeUnit, name: string): CodeUnit[] {
    const all = (this.named.get(name) ?? []).filter((item) => item !== unit);
    const near = all.filter((item) => folder(item.file) === folder(unit.file));
    if (near.length) return near;
    const from = new Set([...unit.imports.values()].map((item) => imported(unit, item)));
    return all.filter((item) => from.has(folder(item.file)));
  }
}

/** These functions and the ones they are written in: a limit may be there. */
function around(units: Iterable<CodeUnit>): Set<CodeUnit> {
  const all = new Set(units);
  for (const unit of [...all]) for (let parent = unit.parent; parent; parent = parent.parent) all.add(parent);
  return all;
}

/** What some functions do together. */
class Pool {
  readonly facts: Fact[] = [];
  readonly keys = new Set<string>();
  readonly literals = new Set<string>();
  private readonly open = new Set<string>();
  private readonly byKey = new Map<string, Fact>();

  constructor(units: Iterable<CodeUnit>) {
    for (const unit of units) {
      for (const fact of unit.facts) {
        this.facts.push(fact);
        if (!this.byKey.has(key(fact))) this.byKey.set(key(fact), fact);
      }
      for (const name of unit.keys) this.keys.add(name);
      for (const literal of unit.literals) this.literals.add(literal);
      for (const part of unit.open) this.open.add(part);
    }
  }

  find(fact: Fact): Fact | undefined {
    return this.byKey.get(key(fact));
  }

  has(fact: Fact): boolean {
    return this.byKey.has(key(fact)) || (isLiteral(fact) && this.literals.has(fact.text));
  }

  /** The fields of this part of a query are all written out. */
  shows(part: string): boolean {
    return !this.open.has(part) && this.facts.some((fact) => fact.kind === "field" && fact.text.startsWith(`${part}.`));
  }
}

/** Compares the old code with the new. */
export function compareLogic(input: LogicInput): LogicReport {
  return { ...new Comparison(input).run(), unread: [...(input.unread ?? [])] };
}

class Comparison {
  private readonly before: readonly CodeUnit[];
  private readonly after: readonly CodeUnit[];
  private readonly old: { reach: Reach; code: Pool; bodies: Set<string> };
  private readonly now: { reach: Reach; code: Pool; bodies: Set<string> };
  private readonly known: Pool;
  /** The new code without what Praxis wrote. */
  private readonly own: readonly CodeUnit[];
  private readonly ownCode: Pool;
  /** In how many functions of the new code each fact is. */
  private readonly spread = new Map<string, number>();
  private readonly singles = new Map<CodeUnit, Pool>();
  private readonly successors = new Map<CodeUnit, CodeUnit | undefined>();
  /** Facts of the new code that belong to one of the old. */
  private readonly explained = new Set<string>();
  private readonly listed = new Map<CodeUnit, LogicFunction>();

  constructor({ before, after, known }: LogicInput) {
    const side = (units: readonly CodeUnit[]) => ({ reach: new Reach(units), code: new Pool(units), bodies: new Set(units.map((unit) => unit.body).filter(Boolean)) });
    [this.before, this.after, this.old, this.now, this.known] = [before, after, side(before), side(after), new Pool(known)];
    const praxis = new Set(known.map((unit) => unit.body));
    this.own = after.filter((unit) => !praxis.has(unit.body) || this.old.bodies.has(unit.body));
    this.ownCode = new Pool(this.own);
    for (const unit of after) for (const fact of once(unit.facts)) this.spread.set(key(fact), (this.spread.get(key(fact)) ?? 0) + 1);
  }

  run(): Omit<LogicReport, "unread"> {
    for (const unit of this.before) if (!this.now.bodies.has(unit.body)) this.compare(unit);
    for (const unit of this.after) if (!this.old.bodies.has(unit.body)) this.added(unit);
    this.unused();
    const functions = [...this.listed.values()];
    for (const item of functions) item.differences.sort((left, right) => rank(left) - rank(right) || left.line - right.line);
    functions.sort((left, right) => rank(left.differences[0]) - rank(right.differences[0]));
    const compared = this.before.filter((unit) => unit.kind === "function");
    const same = compared.filter((unit) => this.now.bodies.has(unit.body)).length;
    return { compared: compared.length, same, moved: compared.filter((unit) => !this.listed.has(unit)).length - same, functions };
  }

  /** Functions that something used and nothing uses any more, such as a check that was taken off a router. */
  private unused(): void {
    const names = (units: readonly CodeUnit[]) => new Set(units.flatMap((unit) => [...unit.refs, ...unit.uses]));
    const [old, now] = [names(this.before), names(this.after)];
    for (const unit of this.before) {
      const next = unit.kind === "function" && old.has(unit.name) ? this.successor(unit) : undefined;
      const before = `${unit.name}()`;
      if (!next?.name || now.has(next.name) || [...this.listed.values()].some((item) => item.differences.some((difference) => difference.before === before))) continue;
      this.list(unit, { kind: "call", before, after: null, ...place(unit), elsewhere: null });
    }
  }

  /* ------------------------------------------------ where a function went */

  /** How much of what a function does another one reaches, 0 to 1. What few functions do counts most. */
  private overlap(unit: CodeUnit, pool: Pool): number {
    let [all, shared] = [0, 0];
    // Which methods a schema or a chain calls says little about whose code it is.
    const facts = unit.facts.filter((fact) => fact.kind !== "call");
    for (const fact of once(facts.length ? facts : unit.facts)) {
      const weight = 1 / (this.spread.get(key(fact)) ?? 1);
      all += weight;
      if (pool.has(fact)) shared += weight;
    }
    return all ? shared / all : 0;
  }

  /** What a function does without those it calls. */
  private alone(unit: CodeUnit): Pool {
    if (!this.singles.has(unit)) this.singles.set(unit, new Pool([unit]));
    return this.singles.get(unit)!;
  }

  /** The function that does now what this one did: the one with its name or its route, or the one that reaches most of its code. */
  private successor(unit: CodeUnit): CodeUnit | undefined {
    if (this.successors.has(unit)) return this.successors.get(unit);
    const nearest = (candidates: readonly CodeUnit[]) => candidates
      .map((item) => ({ item, score: this.overlap(unit, this.now.reach.pool(item)), own: this.overlap(unit, this.alone(item)), size: this.now.reach.pool(item).facts.length }))
      .sort((left, right) => right.score - left.score || right.own - left.own || left.size - right.size)[0];
    const find = (): CodeUnit | undefined => {
      // A move spreads what a file does outside its functions, so that is looked for everywhere.
      if (unit.kind === "file") return undefined;
      const same = unit.route === undefined ? undefined : this.own.find((item) => item.route === unit.route);
      if (same) return same;
      const twin = this.now.bodies.has(unit.body) ? this.own.find((item) => item.body === unit.body && item.name === unit.name) : undefined;
      if (twin) return twin;
      const named = unit.name ? nearest(this.own.filter((item) => item.name === unit.name && item.kind === unit.kind)) : undefined;
      if (named && named.score >= 0.5) return named.item;
      const other = nearest(this.own.filter((item) => item.kind !== "file"));
      if (other && other.score >= 0.5) return other.item;
      return unit.kind === "value" ? undefined : named?.item;
    };
    const found = find();
    this.successors.set(unit, found);
    return found;
  }

  /* ------------------------------------------- what a function did before */

  private compare(unit: CodeUnit): void {
    const next = this.successor(unit);
    const pool = next ? this.work(unit, next) : this.now.code;
    const oldPool = this.old.reach.pool(unit);
    const fresh = pool.facts.filter((fact) => !oldPool.has(fact));
    const unused = () => fresh.filter((fact) => !this.explained.has(key(fact)));
    const differ = (fact: Fact, now?: Fact) => this.differ(unit, fact, now);
    /** New conditions that are an old one with other names. */
    const taken = new Set<Fact>();
    if (unit.kind === "function" && unit.name && !next && unit.facts.length === 0) this.list(unit, { kind: "function", before: unit.label, after: null, ...place(unit), elsewhere: null });

    for (const fact of once(unit.facts)) {
      const same = pool.facts.filter((item) => item.kind === fact.kind && item.text === fact.text);
      switch (fact.kind) {
        case "condition":
        case "calculation": {
          const found = pool.facts.filter((item) => this.sameAtoms(fact, item, false));
          // The same names compared in another way: a change, before it is taken for another condition with other names.
          const turned = found.length ? undefined : fresh.find((item) => !taken.has(item) && !this.explained.has(key(item)) && sameNames(fact, item));
          if (turned) {
            taken.add(turned);
            differ(fact, turned);
            break;
          }
          if (!found.length) found.push(...fresh.filter((item) => !taken.has(item) && this.sameAtoms(fact, item, true, oldPool, pool)));
          for (const item of found) taken.add(item);
          for (const item of found) this.explained.add(key(item));
          if (!found.length) differ(fact, this.closest(fact, unused()));
          // Joined by another operator wherever it is, or nothing stops there any more.
          else if (found.every((item) => swapped(fact, item)) || (fact.stops && found.every((item) => item.stops === false))) differ(fact, found[0]);
          break;
        }
        case "number":
        case "text": {
          // The value of a key is that key's, wherever it is. An argument of a call can be anything, so it must look alike.
          const argument = fact.context?.includes("#");
          const instead = fact.context === undefined || (argument && !next) ? undefined : unused().find((item) => item.kind === fact.kind && item.context === fact.context
            && (fact.kind === "number" || !argument || words(fact.text).size < 2 || alike(fact, [item]) !== undefined));
          if (!pool.has(fact)) differ(fact, instead ?? alike(fact, unused()));
          else if (instead && !same.some((item) => item.context === fact.context)) differ(fact, instead);
          else if (fact.number && same.length && same.every((item) => item.number && item.number !== fact.number)) differ(fact, same[0]);
          else if (same.length && same.every((item) => swapped(fact, item))) differ(fact, same[0]);
          break;
        }
        case "field": {
          const [part, name] = fact.text.includes(".") ? fact.text.split(".") : ["", fact.text];
          const fields = same.filter((item) => !item.table || !fact.table || item.table === fact.table);
          if (fields.some((item) => !item.value || !fact.value || item.value === fact.value)) break;
          // data: input hides its fields; then the name must be in some object.
          if (fields.length === 0 && part && !pool.shows(part) && pool.keys.has(name)) {
            // The object may be written out where it is passed on: { staff: true } that became { staff: false }.
            const plain = fact.value ? pool.facts.filter((item) => item.kind === "field" && item.text === name && item.value) : [];
            const changed = plain.find((item) => fresh.includes(item));
            if (plain.some((item) => item.value === fact.value)) this.explained.add(`field ${name}`);
            else if (changed) differ(fact, changed);
            break;
          }
          differ(fact, fields[0]);
          break;
        }
        case "query":
          if (!same.length) differ(fact, unused().find((item) => item.kind === "query" && item.text.split(".")[0] === fact.text.split(".")[0]));
          break;
        case "result":
          if (!same.length) differ(fact);
          break;
        case "call":
          if (fact.guard) {
            if ((this.old.reach.has(fact.text) || unit.imports.has(fact.text)) && !this.guards(next, fact.text)) differ(fact);
          } else if (!same.length && !(next && this.reaches(next, fact.text))) differ(fact);
      }
    }
    if (!next) return;
    this.count(unit, next);
    this.order(unit, next);
  }

  /**
   * A function that moved as a whole is compared piece by piece as well: of two
   * equal checks, one can be gone. After a split that says nothing, because
   * what a function did twice is often written once then.
   */
  private count(unit: CodeUnit, next: CodeUnit): void {
    const left = [...next.facts];
    const tests: Array<(fact: Fact, item: Fact) => boolean> = [
      (fact, item) => key(item) === key(fact) && item.context === fact.context && !swapped(fact, item),
      (fact, item) => key(item) === key(fact),
      (fact, item) => fact.atoms !== undefined && this.sameAtoms(fact, item, true, this.old.reach.pool(unit), this.now.reach.pool(next)),
    ];
    const gone: Array<[Fact, Fact | undefined]> = [];
    const facts = unit.facts.filter((fact) => !fact.guard);
    let rest = facts;
    for (const test of tests) {
      rest = rest.filter((fact) => {
        const index = left.findIndex((item) => test(fact, item));
        if (index < 0) return true;
        const [item] = left.splice(index, 1);
        if (swapped(fact, item)) gone.push([fact, item]);
        return false;
      });
    }
    if (rest.length > Math.max(1, facts.length / 4) || rest.length === facts.length) return;
    gone.push(...rest.map((fact): [Fact, undefined] => [fact, undefined]));
    // A new helper may have the name of an old function somewhere else.
    const old = (item: CodeUnit) => this.before.some((other) => other.name === item.name && other.kind === item.kind && this.successor(other) === item);
    const split = new Pool([...this.now.reach.calls(next)].filter((item) => item !== next && (item.name === unit.name || !this.old.reach.has(item.name) || !old(item))));
    // One of several that change a value is one to read; of the rest, a split leaves out or adds some by itself.
    const tookOver = (fact: Fact) => split.has(fact) || (fact.atoms !== undefined && split.facts.some((item) => tests[2](fact, item)))
      || (fact.kind === "call" && ((!fact.effect && !this.old.reach.has(fact.text) && !CHANGES_A_VALUE.has(fact.text)) || (this.old.reach.has(fact.text) && this.reaches(next, fact.text))));
    for (const [fact, now] of gone) {
      if (!now && tookOver(fact)) continue;
      const [before, after] = now ? versions(fact, now) : [excerpt(display(fact)), null];
      if (this.listed.get(unit)?.differences.some((item) => item.kind === fact.kind && item.before === before)) continue;
      this.list(unit, { kind: fact.kind, before, after, ...place(now ?? fact), elsewhere: null });
    }
  }

  /**
   * What the new function does itself or in functions split off from it. What it
   * calls that the old one called too is that function's work: a check there
   * does not make up for one that is gone here.
   */
  private work(unit: CodeUnit, next: CodeUnit): Pool {
    const others = [...this.old.reach.calls(unit)].filter((item) => item.kind === "function" && !around([item]).has(unit)).flatMap((item) => {
      const other = this.successor(item);
      return other && other !== next && other.name === item.name && this.overlap(item, this.alone(other)) >= 0.5 ? [other] : [];
    });
    return new Pool(around(this.now.reach.follow(next, new Set(others))));
  }

  /** The new function calls, joins in or passes on the old function with this name. */
  private reaches(next: CodeUnit, name: string): boolean {
    const called = this.now.reach.calls(next);
    if ([...called].some((item) => item.refs.has(name) || item.uses.has(name))) return true;
    return this.before.filter((item) => item.name === name && item.kind === "function").some((target) => {
      const successor = this.successor(target);
      return target.facts.length === 0 || (successor !== undefined && called.has(successor)) || this.overlap(target, this.now.reach.pool(next)) >= 0.5;
    });
  }

  /** A check before a route's handler is still there: beside it or on its router, by its name or a new one, or written out. */
  private guards(next: CodeUnit | undefined, name: string): boolean {
    const near = next ? [...around(this.now.reach.calls(next))] : this.after;
    const targets = this.before.filter((item) => item.name === name && item.kind === "function");
    const names = [name, ...targets.flatMap((target) => this.successor(target)?.name || [])];
    return names.some((item) => near.some((unit) => unit.refs.has(item) || unit.uses.has(item)))
      || (next !== undefined && targets.some((target) => target.facts.length > 0 && this.overlap(target, this.now.reach.pool(next)) >= 0.5));
  }

  private differ(unit: CodeUnit, fact: Fact, now?: Fact): void {
    if (now) this.explained.add(key(now));
    const other = now ? undefined : this.ownCode.find(fact);
    // A number or a library call that is used somewhere else has moved. A decision, a text or a function of the project may only have a double there.
    if (other && (fact.kind === "number" || fact.kind === "result" || (fact.kind === "call" && !fact.guard && !this.old.reach.has(fact.text)))) return;
    const [before, after] = now ? versions(fact, now) : [excerpt(display(fact)), null];
    this.list(unit, { kind: fact.kind, before, after, ...place(now ?? fact), elsewhere: other ? place(other) : null });
  }

  private list(unit: CodeUnit, difference: LogicDifference): void {
    if (!this.listed.has(unit)) {
      const next = this.successor(unit);
      this.listed.set(unit, { name: unit.route ?? unit.label, before: place(unit), after: next ? place(next) : null, differences: [] });
    }
    this.listed.get(unit)!.differences.push(difference);
  }

  /** Two calls that one function still makes, in another order. */
  private order(unit: CodeUnit, next: CodeUnit): void {
    const single = (item: CodeUnit) => {
      const calls = item.facts.filter((fact) => fact.effect);
      return calls.filter((fact) => calls.filter((other) => other.text === fact.text).length === 1);
    };
    const old = single(unit);
    for (const item of this.now.reach.calls(next)) {
      const now = single(item);
      const both = old.filter((fact) => now.some((other) => other.text === fact.text)).map((fact) => ({ fact, now: now.find((other) => other.text === fact.text)! }));
      both.forEach(({ fact, now: here }, index) => {
        const later = both[index + 1];
        if (!later || now.indexOf(here) < now.indexOf(later.now)) return;
        this.list(unit, { kind: "order", before: `${fact.text}() before ${later.fact.text}()`, after: `${later.fact.text}() before ${fact.text}()`, ...place(later.now), elsewhere: null });
      });
    }
  }

  /** The same name, or one a move gives: another variable, a value that got a name, a new function around the old expression. */
  private sameName(old: Name, now: Name): boolean {
    if (old.text === now.text) return !(old.of?.property && now.of?.property && old.of.text !== now.of.text);
    if (old.call && now.call) return this.now.reach.has(now.text) && !this.old.reach.has(now.text) && !this.now.reach.has(old.text);
    if (old.call || now.call) return !(old.call ? now : old).property;
    return !(old.property && now.property);
  }

  /** The condition or calculation that has most in common with a lost one: names and values, not the operator alone. */
  private closest(fact: Fact, candidates: readonly Fact[]): Fact | undefined {
    const parts = (item: Fact) => (item.atoms ?? []).flatMap((atom) => atom.literal ?? atom.name?.text ?? []);
    const same = candidates.filter((item) => item.kind === fact.kind);
    return best(same, (item) => common(parts(fact), parts(item))) ?? best(same, (item) => {
      // order.ownerId !== userId and row.id !== user: one side is the same.
      const pairs = (fact.atoms ?? []).map((atom, index) => [atom, item.atoms?.[index]] as const);
      if (pairs.length !== item.atoms?.length || pairs.some(([atom, other]) => atom.op !== other?.op)) return 0;
      const values = pairs.filter(([atom]) => atom.op === undefined);
      return values.length < 2 ? 0 : values.filter(([atom, other]) => (atom.name && other!.name ? this.sameName(atom.name, other!.name) : atom.literal !== undefined && atom.literal === other!.literal)).length / values.length;
    });
  }

  private sameAtoms(old: Fact, now: Fact, renamed: boolean, oldPool?: Pool, newPool?: Pool): boolean {
    const [left, right] = [old.atoms ?? [], now.atoms ?? []];
    return old.kind === now.kind && left.length === right.length && left.every((atom, index) => {
      const other = right[index];
      if (atom.op !== undefined || other.op !== undefined) return atom.op === other.op;
      if (atom.literal !== undefined && other.literal !== undefined) return atom.literal === other.literal;
      if (atom.name && other.name) return (renamed || (atom.name.text === other.name.text && atom.name.call === other.name.call)) && this.sameName(atom.name, other.name);
      if (!renamed) return false;
      // A constant in the place of its value, or the other way round.
      const [literal, name, pool] = atom.literal !== undefined ? [atom.literal, other.name!, newPool!] : [other.literal!, atom.name!, oldPool!];
      return !name.call && pool.literals.has(literal.replace(/^"|"$/g, ""));
    });
  }

  /* ---------------------------------------------------------- what is new */

  private added(unit: CodeUnit): void {
    let owner: CodeUnit | undefined | null = null;
    for (const fact of once(unit.facts)) {
      if (fact.kind === "call" || fact.kind === "result" || this.explained.has(key(fact)) || this.known.has(fact) || this.old.code.has(fact)) continue;
      // An option of a function of the project itself, not of a library.
      if (fact.kind === "field" && !fact.text.includes(".") && this.after.some((item) => item.body.includes(`. ${fact.text}`))) continue;
      const difference: LogicDifference = { kind: fact.kind, before: null, after: excerpt(display(fact)), ...place(fact), elsewhere: null };
      if (owner === null) owner = this.owner(unit);
      if (owner) this.list(owner, difference);
      else if (fact.kind !== "text") {
        // Code that is new altogether: what it decides matters, what it is called does not.
        if (!this.listed.has(unit)) this.listed.set(unit, { name: unit.route ?? unit.label, before: null, after: place(unit), differences: [] });
        this.listed.get(unit)!.differences.push(difference);
      }
    }
  }

  /** The old function whose work this new one does: the one it succeeds, or the closest that reaches it in the same folder. */
  private owner(unit: CodeUnit): CodeUnit | undefined {
    const size = (item: CodeUnit) => (this.successor(item) === unit ? 0 : this.now.reach.calls(this.successor(item)!).size);
    return this.before
      .filter((item) => {
        const next = this.successor(item);
        return next !== undefined && (next === unit || (item.kind === "function" && folder(next.file) === folder(unit.file) && this.now.reach.calls(next).has(unit)));
      })
      .sort((left, right) => size(left) - size(right))[0];
  }
}

/** Methods that make another value of one: without it, " a@b.c" is another address. */
const CHANGES_A_VALUE = new Set(["trim", "trimStart", "trimEnd", "toLowerCase", "toUpperCase", "normalize", "strip", "lower", "upper", "casefold", "TrimSpace", "ToLower", "ToUpper"]);

/* ---------------------------------------------------------------- likeness */

/** Two conditions or calculations of the same names, in the same order. */
function sameNames(left: Fact, right: Fact): boolean {
  const names = (fact: Fact) => (fact.atoms ?? []).flatMap((atom) => (atom.name ? [`${atom.name.of?.text ?? ""}.${atom.name.text}`] : []));
  const mine = names(left);
  return left.kind === right.kind && mine.length > 0 && mine.join(" ") === names(right).join(" ");
}

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);

/** The candidate with the highest score, when that is at least a half. */
function best(candidates: readonly Fact[], score: (item: Fact) => number): Fact | undefined {
  const [first] = candidates.map((item) => ({ item, score: score(item) })).sort((left, right) => right.score - left.score);
  return first && first.score >= 0.5 ? first.item : undefined;
}

const common = (mine: readonly string[], theirs: readonly string[]) => mine.filter((item) => theirs.includes(item)).length / Math.max(mine.length, theirs.length, 1);

/** The text that says nearly the same. */
function alike(fact: Fact, candidates: readonly Fact[]): Fact | undefined {
  if (fact.kind !== "text") return undefined;
  const mine = [...words(fact.text)];
  return best(candidates.filter((item) => item.kind === "text"), (item) => common(mine, [...words(item.text)]));
}

/* -------------------------------------------------------------- as text */

const LEAD: ReadonlyArray<LogicDifference["kind"]> = ["function", "condition", "calculation", "query", "field", "number", "text", "result", "order", "call", "statement"];
/** What is changed or gone comes before what is new, and a decision before a text. */
export const rank = (difference: LogicDifference) => (difference.before === null ? LEAD.length : 0) + LEAD.indexOf(difference.kind);

function display(fact: Fact): string {
  if (fact.kind === "text") return `${fact.number ? `${fact.number} ` : ""}"${withoutSecret(fact.text)}"`;
  if (fact.kind === "number" && fact.context) return `${fact.context.replace(/#\d+$/, "()")}: ${fact.text}`;
  if (fact.kind === "field" && fact.value) return `${fact.text}: ${fact.value}`;
  if (fact.kind === "call" || fact.kind === "query") return `${fact.text}()`;
  return withoutKeys(fact.shown ?? fact.text);
}

/** Code whose texts are shortened where they may be a key. */
const withoutKeys = (source: string) => source.replace(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g, (_all, quote: string, text: string) => `${quote}${withoutSecret(text)}${quote}`);

/** A fact before and now, as the list shows the two. */
function versions(before: Fact, now: Fact): [string, string] {
  const [left, right] = excerpts(display(before), display(now));
  if (left === right && swapped(before, now)) return [`${left} (with ${before.joins![0]})`, `${right} (with ${now.joins![0]})`];
  if (before.stops && now.stops === false) return [`${left} (then stops)`, `${right} (then goes on)`];
  return [left, right];
}

/** The name of an environment variable, such as SMS4YOU_SENDER_NUMBER: words, each with a few digits at most. */
const VARIABLE = /^[A-Z]+\d?[A-Z]*\d{0,2}(?:_(?:[A-Z]+\d?[A-Z]*\d{0,2}|\d{1,3}))+$/;

/** The report is committed and shown, so a text that may be a key or an address with a password is not repeated. */
const withoutSecret = (text: string) => ((text.match(/\w{16,}/g) ?? []).some((word) => /\d/.test(word) && /[A-Za-z]/.test(word) && !(word.length < 64 && VARIABLE.test(word))) || /:\/\/[^\s/:]*:[^\s/@]*@/.test(text) ? `${text.slice(0, 4)}… (${text.length} characters)` : text);

const LONGEST = 160;
const cut = (text: string, from: number) => `${from > 0 ? "…" : ""}${text.slice(from, from + LONGEST)}${from + LONGEST < text.length ? "…" : ""}`;
const excerpt = (text: string) => cut(text, 0);

/** Two versions of a long text, from shortly before they differ. */
function excerpts(before: string, after: string): [string, string] {
  if (before.length <= LONGEST && after.length <= LONGEST) return [before, after];
  let index = 0;
  while (index < before.length && before[index] === after[index]) index += 1;
  const from = Math.max(0, index - 40);
  return [cut(before, from), cut(after, from)];
}

/** Code of a statement for the list, and two versions of one from shortly before they differ, without what may be a key. */
export const shownCode = (text: string): string => excerpt(withoutKeys(text));
export const shownVersions = (before: string, after: string): [string, string] => excerpts(withoutKeys(before), withoutKeys(after));

const spot = ({ file, line }: LogicPlace) => `${file}:${line}`;
/** Code in a sentence, also when it holds backticks, the way Prettier writes it. */
function code(text: string): string {
  const inside = new Set((text.match(/`+/g) ?? []).map((run) => run.length));
  let count = 1;
  while (inside.has(count)) count += 1;
  const space = /^`|`$/.test(text) ? " " : "";
  return `${"`".repeat(count)}${space}${text.trim()}${space}${"`".repeat(count)}`;
}

function differenceLine(difference: LogicDifference): string {
  const { kind, before, after, elsewhere } = difference;
  if (before === null) return `New ${kind}: ${code(after!)} (${spot(difference)}).`;
  if (after !== null) return `Changed ${kind}: ${code(before)} is now ${code(after)} (${spot(difference)}).`;
  return `Gone, ${kind}: ${code(before)} (was ${spot(difference)}${elsewhere ? `; the same is in ${spot(elsewhere)}, which this code does not reach` : ""}).`;
}

function functionLine({ name, before, after }: LogicFunction): string {
  if (!before) return `${name}, new: ${spot(after!)}`;
  return `${name}, ${spot(before)}${after ? `, now ${spot(after)}` : ""}`;
}

/** How much was compared, in a sentence. */
export function logicSummary({ compared, same, moved, functions, unread }: LogicReport): string {
  const rest = functions.length ? ` ${functions.length === 1 ? "One place is" : `${functions.length} places are`} left to read.` : " It found nothing else to read.";
  return `Of ${compared} functions, ${same} have the same code and ${moved} were split or connected in another way with nothing found missing.${rest}${unread.length ? ` These files could not be read: ${unread.join(", ")}.` : ""}`;
}

/** The list for a terminal. */
export const logicText = (report: LogicReport): string[] =>
  report.functions.flatMap((item) => ["", functionLine(item), ...item.differences.map((difference) => `  ${differenceLine(difference)}`)]);

/** The list for the decision record. */
export const logicMarkdown = (functions: readonly LogicFunction[]): string =>
  functions.map((item) => `- ${functionLine({ ...item, name: code(item.name) })}\n${item.differences.map((difference) => `  - ${differenceLine(difference)}`).join("\n")}`).join("\n");
