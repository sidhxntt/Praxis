import http from "node:http";
import type { AppRoute } from "../../routes";
import { GoFile, GoFunction, GoProject, isGroup, isName, isOp, listed, Node, plain, statements } from "./source";

/*
 * The routes a Gin application registers, found by reading its code: groups
 * with their prefixes, routers handed to other functions, routers kept in a
 * field, and constants in paths. It follows what the code does, statement by
 * statement, without running it. A path that is made at run time is reported
 * apart, so the agent completes the list and the person confirms it.
 */

/** What runs before a handler and may refuse the request. */
export interface Guard {
  /** RequireRole for auth.RequireRole("admin"). */
  name: string;
  /** Without the package it is in: RequireRole("admin"). */
  text: string;
  /** The texts and numbers it is given. */
  values: string[];
}

export interface Handler {
  /** The function or method, "" for one written in place. */
  name: string;
  /** The folder of its package, when the code says it. */
  folder?: string;
  file: string;
  line: number;
}

export interface GinRoute extends AppRoute {
  guards: Guard[];
  handler?: Handler;
}

export interface FoundRoutes {
  routes: GinRoute[];
  /** Routes on a router that nothing found hands over; their paths may lack a prefix. */
  unmounted: GinRoute[];
  /** Where a route is registered whose path is made at run time: "internal/api/router.go:40". */
  unread: string[];
}

interface Router {
  prefix: string;
  guards: Guard[];
}

interface Scope {
  file: GoFile;
  folder: string;
  /** Local names that hold a router. */
  routers: Map<string, Router>;
  /** Local names that hold a text. */
  texts: Map<string, string>;
  /** Local names and parameters that stand for another expression, with where that was written: signedIn, for auth.SignedIn(service). */
  values: Map<string, Given>;
  receiver?: string;
  stack: readonly GoFunction[];
}
interface Given {
  items: readonly Node[];
  scope: Scope;
}

const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD", "Any"]);
const GIN = "github.com/gin-gonic/gin";
const ROUTER_TYPE = /\bgin\.(Engine|RouterGroup|IRouter|IRoutes)\b/;

const joined = (prefix: string, path: string): string => {
  const all = `${prefix}/${path}`.replace(/\/{2,}/g, "/");
  // gin's own join: only a slash the route itself ends with stays.
  return all.length > 1 && all.endsWith("/") && !path.endsWith("/") ? all.slice(0, -1) : all || "/";
};

export function findRoutes(project: GoProject): FoundRoutes {
  return new Reader(project).read();
}

class Reader {
  private routes = new Map<string, GinRoute>();
  private readonly unread = new Set<string>();
  /** Routers kept in a field, by "folder:field". */
  private readonly fields = new Map<string, Router>();
  private readonly functions = new Map<string, Array<{ file: GoFile; code: GoFunction }>>();
  private readonly reached = new Set<GoFunction>();
  private readonly constants = new Map<string, string>();

  constructor(private readonly project: GoProject) {
    for (const file of project.files) {
      for (const code of file.functions) this.functions.set(code.name, [...(this.functions.get(code.name) ?? []), { file, code }]);
      for (const value of file.values) if (value.names.length === 1 && value.items.length === 1 && value.items[0].kind === "text") this.constants.set(`${file.folder}:${value.names[0]}`, value.items[0].value);
    }
  }

  read(): FoundRoutes {
    const all = this.project.files.flatMap((file) => file.functions.map((code) => ({ file, code })));
    const takesRouter = (code: GoFunction) => code.parameters.some((item) => ROUTER_TYPE.test(item.type));
    // Twice: a router kept in a field may be used in a function that is written before the one that makes it.
    for (const round of [1, 2]) {
      this.routes = new Map();
      this.reached.clear();
      this.unread.clear();
      for (const { file, code } of all) if (!takesRouter(code) && (round === 2 || code.body.length > 0)) this.run(file, code, [], []);
    }
    const routes = this.routes;
    this.routes = new Map();
    for (const { file, code } of all) {
      if (!takesRouter(code) || this.reached.has(code)) continue;
      this.run(file, code, code.parameters.map((item) => (ROUTER_TYPE.test(item.type) ? { prefix: "", guards: [] } : undefined)), []);
    }
    const order = (a: GinRoute, b: GinRoute) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : 1);
    return {
      routes: [...routes.values()].sort(order),
      unmounted: [...this.routes].filter(([key]) => !routes.has(key)).map(([, route]) => route).sort(order),
      unread: [...this.unread].sort(),
    };
  }

  /** Goes through a function; gives the router it returns. */
  private run(file: GoFile, code: GoFunction, given: ReadonlyArray<Router | undefined>, stack: readonly GoFunction[], values: readonly Given[] = []): Router | undefined {
    if (stack.includes(code) || stack.length > 12) return undefined;
    this.reached.add(code);
    const scope: Scope = { file, folder: file.folder, routers: new Map(), texts: new Map(), values: new Map(), receiver: code.receiver?.name, stack: [...stack, code] };
    code.parameters.forEach((item, index) => {
      if (given[index]) scope.routers.set(item.name, given[index]!);
      const value = values[index];
      if (!value) return;
      const text = this.text(value.items, value.scope);
      if (text !== undefined) scope.texts.set(item.name, text);
      else scope.values.set(item.name, value);
    });
    return this.block(code.body, scope);
  }

  private block(items: readonly Node[], scope: Scope): Router | undefined {
    let returned: Router | undefined;
    for (const statement of statements(items)) returned = this.statement(statement, scope) ?? returned;
    return returned;
  }

  private statement(items: Node[], scope: Scope): Router | undefined {
    const assign = items.findIndex((item) => isOp(item, ":=") || isOp(item, "="));
    const isReturn = isName(items[0], "return");
    const from = isReturn ? 1 : assign < 0 ? (isName(items[0], "go") || isName(items[0], "defer") ? 1 : 0) : assign + 1;
    const value = items.slice(from);
    const first = listed(value)[0] ?? [];
    const result = this.router(first, scope);
    if (result) {
      if (assign >= 0) this.bind(items.slice(0, assign), result.router, scope);
      return isReturn ? result.router : undefined;
    }
    if (assign === 1 && isName(items[0])) {
      const text = this.text(first, scope);
      if (text !== undefined) scope.texts.set(items[0].value, text);
      else scope.values.set(items[0].value, { items: first, scope: { ...scope, values: new Map(scope.values) } });
    }
    let returned: Router | undefined;
    this.calls(value, scope);
    // The blocks of if, for and { }, and functions written in place, share the names around them.
    for (const item of items) if (isGroup(item)) returned = this.inside(item, scope) ?? returned;
    return isReturn ? undefined : returned;
  }

  private inside(group: Node, scope: Scope): Router | undefined {
    if (group.kind === "{") {
      // Server{router: r}: a field that is given a router.
      for (const entry of listed(group.items)) {
        if (isName(entry[0]) && isOp(entry[1], ":")) {
          const result = this.router(entry.slice(2), scope);
          if (result) this.fields.set(`${scope.folder}:${entry[0].value}`, result.router);
        }
      }
      return this.block(group.items, scope);
    }
    let returned: Router | undefined;
    for (const item of group.items) if (isGroup(item)) returned = this.inside(item, scope) ?? returned;
    return returned;
  }

  private bind(target: readonly Node[], router: Router, scope: Scope): void {
    const left = listed(target)[0] ?? [];
    if (left.length === 1 && isName(left[0])) scope.routers.set(left[0].value, router);
    else if (left.length > 2 && isName(left[left.length - 1])) this.fields.set(`${scope.folder}:${left[left.length - 1].value}`, router);
  }

  /** A router this expression gives, with everything it registers on the way: r.Group("/x"), gin.New(), NewEngine(cfg). */
  private router(items: readonly Node[], scope: Scope): { router: Router } | undefined {
    let index = isOp(items[0], "&") || isOp(items[0], "*") ? 1 : 0;
    let router: Router | undefined;
    const [first, dot, second, list] = items.slice(index);
    if (!isName(first)) return undefined;
    const alias = scope.file.imports.get(first.value);
    if (alias === GIN && isOp(dot, ".") && isGroup(list, "(")) {
      if (!isName(second, "New") && !isName(second, "Default")) return undefined;
      router = { prefix: "", guards: second.value === "Default" ? ["Logger", "Recovery"].map((name) => ({ name, text: `${name}()`, values: [] })) : [] };
      index += 4;
    } else if (scope.routers.has(first.value)) {
      router = scope.routers.get(first.value)!;
      index += 1;
    } else {
      // s.router, app.http.engine: a field, by its last name before the call.
      let end = index;
      while (isOp(items[end + 1], ".") && isName(items[end + 2]) && !isGroup(items[end + 3], "(")) end += 2;
      const field = end > index ? items[end].value : undefined;
      const known = field && alias === undefined ? this.fields.get(`${scope.folder}:${field}`) ?? [...this.fields].find(([key]) => key.endsWith(`:${field}`))?.[1] : undefined;
      if (known) {
        router = known;
        index = end + 1;
      } else {
        const call = this.callee(items, index, scope);
        if (!call || !/gin\.|http\.Handler|\*?\w*(Engine|Router)/.test(call.target.code.results)) return undefined;
        router = this.follow(call, scope);
        if (!router) return undefined;
        index = call.end;
      }
    }
    while (isOp(items[index], ".") && isName(items[index + 1])) {
      const name = items[index + 1];
      const next = items[index + 2];
      if (!isGroup(next, "(")) {
        if (name.value !== "RouterGroup") break;
        index += 2;
        continue;
      }
      const parts = listed(next.items);
      if (name.value === "Group") {
        const prefix = this.text(parts[0] ?? [], scope);
        if (prefix === undefined) this.unread.add(`${scope.file.file}:${name.line}`);
        router = { prefix: joined(router.prefix, prefix ?? ""), guards: [...router.guards, ...this.guards(parts.slice(1), scope)] };
      } else if (name.value === "Use") router.guards.push(...this.guards(parts, scope));
      else if (!this.register(router, name, parts, scope)) break;
      index += 3;
    }
    return { router };
  }

  /** Adds a route; false when the method registers none. */
  private register(router: Router, name: Node, parts: Node[][], scope: Scope): boolean {
    let methods: Array<string | undefined>;
    let rest = parts;
    let suffix = "";
    if (METHODS.has(name.value)) methods = [name.value === "Any" ? "ALL" : name.value];
    else if (name.value === "Handle") [methods, rest] = [[this.text(parts[0] ?? [], scope)], parts.slice(1)];
    else if (name.value === "Match") [methods, rest] = [listed(parts[0]?.[parts[0].length - 1]?.items ?? []).map((item) => this.text(item, scope)), parts.slice(1)];
    else if (/^Static(FS)?$/.test(name.value)) [methods, suffix] = [["GET"], "/*filepath"];
    else if (/^StaticFile(FS)?$/.test(name.value)) methods = ["GET"];
    else return false;
    const path = this.text(rest[0] ?? [], scope);
    const source = `${scope.file.file}:${name.line}`;
    if (path === undefined || methods.some((method) => method === undefined)) {
      this.unread.add(source);
      return true;
    }
    const isStatic = name.value.startsWith("Static");
    const own = isStatic ? [] : rest.slice(1);
    const last = own[own.length - 1];
    const { guards, handler } = last ? this.handler(last, name, scope) : { guards: [], handler: undefined };
    for (const method of methods as string[]) {
      const route: GinRoute = { method, path: joined(router.prefix, `${path}${suffix}`), source, guards: [...router.guards, ...this.guards(own.slice(0, -1), scope), ...guards], ...(handler ? { handler } : {}) };
      const key = `${route.method} ${route.path}`;
      // Gin takes a route once. Read twice, the way that came from the start of the program knows more of what stands before it.
      if ((this.routes.get(key)?.guards.length ?? -1) < route.guards.length) this.routes.set(key, route);
    }
    return true;
  }

  private handler(items: Node[], at: Node, scope: Scope): { guards: Guard[]; handler: Handler } {
    const here = { file: scope.file.file, line: at.line };
    if (isName(items[0], "func")) return { guards: [], handler: { name: "", ...here } };
    const last = items[items.length - 1];
    if (isGroup(last, "(")) {
      // signedIn(s.getOrder): a function around the handler. h.List(): a function that makes one.
      const inner = listed(last.items).find((part) => isName(part[0], "func") || (isName(part[part.length - 1]) && this.functions.has(part[part.length - 1].value) && part.length <= 5));
      if (inner) {
        const found = this.handler(inner, at, scope);
        return { guards: [...this.guards([items], scope, true), ...found.guards], handler: found.handler };
      }
      return { guards: [], handler: { ...this.named(items.slice(0, -1), scope), ...here } };
    }
    return { guards: [], handler: { ...this.named(items, scope), ...here } };
  }

  private named(items: readonly Node[], scope: Scope): Pick<Handler, "name" | "folder"> {
    const name = items[items.length - 1]?.value ?? "";
    const alias = isName(items[0]) ? scope.file.imports.get(items[0].value) : undefined;
    const folder = alias ? this.project.folderOf(alias) : (this.functions.get(name) ?? []).some(({ file }) => file.folder === scope.folder) ? scope.folder : undefined;
    return { name, ...(folder === undefined ? {} : { folder }) };
  }

  private guards(parts: readonly Node[][], scope: Scope, around = false): Guard[] {
    return parts.flatMap((part) => {
      // A list of them that is spread: middleware..., opts.Middleware...
      if (isOp(part[part.length - 1], "...")) {
        const list = this.resolve({ items: part.slice(0, -1), scope });
        return list ? this.members(list) : [];
      }
      const known = part.length === 1 && isName(part[0]) ? scope.values.get(part[0].value) : undefined;
      if (known) return this.guards([[...known.items]], known.scope, around);
      const last = part[part.length - 1];
      const call = isGroup(last, "(");
      const named = call ? part.slice(0, -1) : part;
      const name = named[named.length - 1];
      if (!isName(name) || isName(part[0], "func")) return [];
      const values = call ? listed(last.items).flatMap((item) => (item.length === 1 && (item[0].kind === "text" || item[0].kind === "number") ? [item[0].value] : this.text(item, scope) ?? [])) : [];
      return [{ name: name.value, text: `${name.value}${call ? `(${around ? "…" : listed(last.items).map((item) => plain(item).replace(/\b[a-z]\w*\.(?=[A-Z])/g, "")).join(", ")})` : ""}`, values }];
    });
  }

  /** What a name, or a field of a value written out elsewhere, stands for: opts.Middleware, for the list main gives buildRouter. */
  private resolve(given: Given, depth = 0): Given | undefined {
    const { items, scope } = given;
    const [first, dot, field] = items;
    if (depth > 12 || !isName(first)) return depth > 12 || items.length === 0 ? undefined : given;
    if (items.length === 1) {
      const known = scope.values.get(first.value);
      return known && this.resolve(known, depth + 1);
    }
    if (items.length !== 3 || !isOp(dot, ".") || !isName(field)) return given;
    const owner = scope.values.get(first.value);
    const value = owner && this.resolve(owner, depth + 1);
    const literal = value?.items[value.items.length - 1];
    if (!value || !literal || !isGroup(literal, "{")) return undefined;
    const part = listed(literal.items).find((item) => isName(item[0], field.value) && isOp(item[1], ":"));
    return part && this.resolve({ items: part.slice(2), scope: value.scope }, depth + 1);
  }

  /** The guards of a list: []gin.HandlerFunc{a, b()} and append(list, c). */
  private members({ items, scope }: Given, depth = 0): Guard[] {
    const last = items[items.length - 1];
    if (depth > 12 || !last) return [];
    if (isGroup(last, "{")) return this.guards(listed(last.items), scope);
    if (!isName(items[0], "append") || !isGroup(last, "(")) return [];
    const [list, ...more] = listed(last.items);
    const known = list && this.resolve({ items: list, scope });
    return [...(known ? this.members(known, depth + 1) : []), ...this.guards(more, scope)];
  }

  /* ------------------------------------------------------- texts and calls */

  /** A path or method the code spells out: "/x", a constant, or both joined. */
  private text(items: readonly Node[], scope: Scope): string | undefined {
    let result = "";
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      if (index % 2 === 1 && isOp(node, "+")) continue;
      if (node.kind === "text") result += node.value;
      else if (isName(node)) {
        const alias = scope.file.imports.get(node.value);
        if (alias && isOp(items[index + 1], ".") && isName(items[index + 2])) {
          const folder = this.project.folderOf(alias);
          const value = folder === undefined ? (alias === "net/http" ? /^Method(\w+)$/.exec(items[index + 2].value)?.[1].toUpperCase() : undefined) : this.constants.get(`${folder}:${items[index + 2].value}`);
          if (value === undefined) return undefined;
          result += value;
          const rest = this.after(items.slice(index + 3), scope);
          return rest === undefined ? undefined : result + rest;
        }
        const value = scope.texts.get(node.value) ?? this.constants.get(`${scope.folder}:${node.value}`);
        if (value === undefined) return undefined;
        result += value;
      } else return undefined;
    }
    return items.length ? result : undefined;
  }

  private after(items: readonly Node[], scope: Scope): string | undefined {
    if (items.length === 0) return "";
    return isOp(items[0], "+") ? this.text(items.slice(1), scope) : undefined;
  }

  /** The function of the project that is called at an index: name(...), pkg.Name(...), value.Name(...). */
  private callee(items: readonly Node[], at: number, scope: Scope): { target: { file: GoFile; code: GoFunction }; list: Node; end: number } | undefined {
    let end = at;
    while (isOp(items[end + 1], ".") && isName(items[end + 2])) end += 2;
    const list = items[end + 1];
    const name = items[end];
    if (!isName(name) || !isGroup(list, "(")) return undefined;
    const all = this.functions.get(name.value) ?? [];
    const alias = end === at + 2 ? this.project.folderOf(scope.file.imports.get(items[at].value)) : undefined;
    const target = end === at
      ? all.find(({ file, code }) => file.folder === scope.folder && !code.receiver)
      : alias !== undefined && !scope.routers.has(items[at].value)
        ? all.find(({ file, code }) => file.folder === alias && !code.receiver)
        : all.find(({ file, code }) => code.receiver && file.folder === scope.folder) ?? all.find(({ code }) => code.receiver && code.parameters.some((item) => ROUTER_TYPE.test(item.type))) ?? (all.length === 1 && all[0].code.receiver ? all[0] : undefined);
    return target && { target, list, end: end + 2 };
  }

  private follow({ target, list }: { target: { file: GoFile; code: GoFunction }; list: Node }, scope: Scope): Router | undefined {
    const parts = listed(list.items);
    return this.run(target.file, target.code, parts.map((part) => this.router(part, scope)?.router), scope.stack, parts.map((part) => ({ items: part, scope })));
  }

  /** Calls that hand a router to a function of the project: orders.Register(api, service). */
  private calls(items: readonly Node[], scope: Scope): void {
    for (let index = 0; index < items.length; index += 1) {
      const node = items[index];
      if (isGroup(node, "(")) this.calls(node.items, scope);
      if (!isName(node) || isOp(items[index - 1], ".")) continue;
      // orders.New(db).Register(api): the last call of a chain counts too.
      let at = index;
      for (;;) {
        const call = this.callee(items, at, scope) ?? this.method(items, at);
        if (!call) break;
        const parts = listed(call.list.items);
        if (parts.some((part) => this.holds(part, scope))) this.follow(call, scope);
        if (!isOp(items[call.end], ".") || !isName(items[call.end + 1])) break;
        at = call.end + 1;
      }
    }
  }

  /** The method after a call: .Register(api) of orders.New(db).Register(api). */
  private method(items: readonly Node[], at: number): ReturnType<Reader["callee"]> {
    const [name, list] = [items[at], items[at + 1]];
    if (!isName(name) || !isGroup(list, "(")) return undefined;
    const target = (this.functions.get(name.value) ?? []).find(({ code }) => code.receiver && code.parameters.some((item) => ROUTER_TYPE.test(item.type)));
    // Without one of the project, step over the call: what follows may be one.
    return target ? { target, list, end: at + 2 } : undefined;
  }

  private holds(part: readonly Node[], scope: Scope): boolean {
    const [first] = part;
    if (!isName(first)) return isOp(first, "&") ? this.holds(part.slice(1), scope) : false;
    if (scope.routers.has(first.value)) return true;
    const last = part[part.length - 1];
    return part.length > 2 && isName(last) && this.fields.has(`${scope.folder}:${last.value}`);
  }
}

/* --------------------------------------------------------------- statuses */

/** http.StatusNotFound is 404: the two are the same number, and Node has the same list. */
export const STATUS_CODES: ReadonlyMap<string, string> = new Map([
  ...Object.entries(http.STATUS_CODES).map(([code, text]): [string, string] => [`Status${text!.replace(/[^A-Za-z]/g, "")}`, code]),
  ["StatusTeapot", "418"], ["StatusRequestEntityTooLarge", "413"], ["StatusRequestURITooLong", "414"], ["StatusRequestedRangeNotSatisfiable", "416"], ["StatusNonAuthoritativeInfo", "203"], ["StatusHTTPVersionNotSupported", "505"],
]);
