import type { AppRoute } from "../../routes";
import { allStatements, argumentsOf, assignment, callOf, dotted, importsOf, isGroup, isName, isOp, Modules, Node, parsePython, split, Statement, textOf } from "./python";

/*
 * The routes of a Django project, found by reading its URLconf: the start of
 * the list the behaviour tests must cover. It follows include(), lists that
 * are joined, and the routers of Django REST framework. What it misses, or
 * cannot know (the methods of a view from a package), stage 1 corrects: there
 * the project runs and names its own URL patterns (runtime.ts).
 */

export interface FoundRoutes {
  routes: AppRoute[];
  /** Entries of a URLconf it could not follow: "shop/urls.py:12". */
  unread: string[];
}

/** <int:pk> as :pk and <path:rest> as *rest, the way every stack of adopt writes a path. */
export const fromConverter = (path: string): string => path.replace(/<(?:(\w+):)?(\w+)>/g, (_all, converter: string | undefined, name: string) => `${converter === "path" ? "*" : ":"}${name}`);

/** The same for a regular expression, r"^orders/(?P<pk>\d+)/$"; what cannot be said that way is a wildcard to the end. */
export function fromPattern(pattern: string): string {
  let text = pattern.replace(/^\^|\\Z$|\$$/g, "").replace(/\/\?$/, "/");
  let unnamed = 0;
  // The innermost group first, so that one in another is gone before its outer one is read.
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(/\((\?P<(\w+)>|\?:|)((?:\\.|\[[^\]]*\]|[^()\\[])*)\)([?*+]|\{[^}]*\})?/g, (_all, kind: string, name: string | undefined, inner: string) => {
      if (kind === "?:" && /^[\w/-]*$/.test(inner)) return inner;
      return `${/\/|^\.[*+]$/.test(inner.replace(/\[[^\]]*\]/g, "")) ? "*" : ":"}${name ?? `arg${(unnamed += 1)}`}`;
    });
  }
  text = text.replace(/\\([./-])/g, "$1");
  const odd = /[\\^$()[\]?+|{}]|\*(?![A-Za-z_])/.exec(text);
  return odd ? `${text.slice(0, text.lastIndexOf("/", odd.index) + 1)}*rest` : text;
}

/** Methods of the views most projects take from a package, by the last part of their name. */
const PACKAGE_VIEWS: Readonly<Record<string, string[]>> = {
  LoginView: ["POST"], LogoutView: ["POST"], ObtainAuthToken: ["POST"], obtain_auth_token: ["POST"],
  TokenObtainPairView: ["POST"], TokenRefreshView: ["POST"], TokenVerifyView: ["POST"], TokenBlacklistView: ["POST"],
  PasswordChangeView: ["POST"], PasswordResetView: ["POST"], PasswordResetConfirmView: ["POST"], UserDetailsView: ["GET", "PUT", "PATCH"],
};
/** What the base classes of Django and Django REST framework answer. */
const BASES: Readonly<Record<string, string[]>> = {
  CreateAPIView: ["POST"], ListAPIView: ["GET"], RetrieveAPIView: ["GET"], DestroyAPIView: ["DELETE"], UpdateAPIView: ["PUT", "PATCH"],
  ListCreateAPIView: ["GET", "POST"], RetrieveUpdateAPIView: ["GET", "PUT", "PATCH"], RetrieveDestroyAPIView: ["GET", "DELETE"], RetrieveUpdateDestroyAPIView: ["GET", "PUT", "PATCH", "DELETE"],
  TemplateView: ["GET"], ListView: ["GET"], DetailView: ["GET"], RedirectView: ["GET"], CreateView: ["GET", "POST"], UpdateView: ["GET", "POST"], DeleteView: ["GET", "POST"], FormView: ["GET", "POST"],
};
/** What the base classes of a viewset can do. */
const ACTIONS: Readonly<Record<string, string[]>> = {
  ModelViewSet: ["list", "create", "retrieve", "update", "partial_update", "destroy"], ReadOnlyModelViewSet: ["list", "retrieve"],
  ListModelMixin: ["list"], CreateModelMixin: ["create"], RetrieveModelMixin: ["retrieve"], UpdateModelMixin: ["update", "partial_update"], DestroyModelMixin: ["destroy"],
};
const LIST: ReadonlyArray<[string, string]> = [["GET", "list"], ["POST", "create"]];
const DETAIL: ReadonlyArray<[string, string]> = [["GET", "retrieve"], ["PUT", "update"], ["PATCH", "partial_update"], ["DELETE", "destroy"]];
const HTTP = new Set(["get", "post", "put", "patch", "delete", "options", "head"]);

interface Class {
  bases: string[];
  body: Statement[];
}

/** One file of the project. */
interface Source {
  file: string;
  statements: Statement[];
  imports: Map<string, { module: string; name?: string }>;
  classes: Map<string, Class>;
  /** Functions with their decorators. */
  functions: Map<string, Statement[]>;
  /** Everything a name was given: urlpatterns = [...], urlpatterns += [...]. */
  lists: Map<string, Node[][]>;
  /** Routers with what was registered on them. */
  routers: Map<string, { kind: string; slash: boolean; registered: Array<{ list: Node; line: number }> }>;
}

/** A value with one name written as another, also inside brackets. */
const renamed = (nodes: readonly Node[], from: string, to: string): Node[] => nodes.map((node) => (isName(node, from) ? { ...node, value: to } : node.items.length ? { ...node, items: renamed(node.items, from, to) } : node));

const isDebug = ({ nodes }: Statement) => isName(nodes[0], "if") && nodes.some((node) => isName(node, "DEBUG"));

function readSource(file: string, text: string): Source {
  const source: Source = { file, statements: parsePython(text), imports: new Map(), classes: new Map(), functions: new Map(), lists: new Map(), routers: new Map() };
  let decorators: Statement[] = [];
  const walk = (statements: readonly Statement[]) => {
    for (const statement of statements) {
      const { nodes, body } = statement;
      for (const { local, module, name } of importsOf(statement)) source.imports.set(local, { module, name });
      if (isOp(nodes[0], "@")) {
        decorators.push(statement);
        continue;
      }
      const start = isName(nodes[0], "async") ? 1 : 0;
      if (isName(nodes[start], "def") && nodes[start + 1]) source.functions.set(nodes[start + 1].value, decorators);
      else if (isName(nodes[0], "class") && nodes[1]) source.classes.set(nodes[1].value, { bases: isGroup(nodes[2], "(") ? split(nodes[2].items).flatMap((part) => (isOp(part[1], "=") ? [] : dotted(part)?.name ?? [])) : [], body: body ?? [] });
      // Patterns that are there while debugging only are nothing production answers.
      else if (body && !isDebug(statement)) walk(body);
      decorators = [];
      const given = assignment(statement);
      const call = given && callOf(given.value);
      if (call && /Router$/.test(call.name)) source.routers.set(given.name, { kind: call.name.split(".").pop()!, slash: !argumentsOf(call.list).named.get("trailing_slash")?.some((node) => isName(node, "False")), registered: [] });
      else if (given) {
        // urlpatterns = format_suffix_patterns(urlpatterns): the name inside is what the list was until here.
        const earlier = source.lists.get(given.name) ?? [];
        const kept = `${given.name}#${source.lists.size}`;
        const value = renamed(given.value, given.name, kept);
        source.lists.set(kept, earlier);
        source.lists.set(given.name, [...(given.operator === "+=" ? earlier : []), value]);
      }
      const router = isOp(nodes[1], ".") && isName(nodes[2], "register") && isGroup(nodes[3], "(") ? source.routers.get(nodes[0].value) : undefined;
      router?.registered.push({ list: nodes[3], line: statement.line });
    }
  };
  walk(source.statements);
  return source;
}

const joined = (...parts: string[]) => `/${parts.join("").replace(/^\/+/, "").replace(/\/{2,}/g, "/")}`;

/** Every route below ROOT_URLCONF. */
export function findRoutes(files: ReadonlyMap<string, string>, root: string | undefined): FoundRoutes {
  const modules = new Modules(files.keys());
  const sources = new Map<string, Source>();
  const load = (file: string): Source => {
    if (!sources.has(file)) sources.set(file, readSource(file, files.get(file)!));
    return sources.get(file)!;
  };
  /** The file and the name there that a name in this file stands for. */
  const follow = (source: Source, name: string, seen: readonly string[] = []): { source: Source; name: string } | undefined => {
    const here = `${source.file} ${name}`;
    if (seen.includes(here)) return undefined;
    const [first, ...rest] = name.split(".");
    if (rest.length === 0 && (source.classes.has(first) || source.functions.has(first) || source.lists.has(first) || source.routers.has(first))) return { source, name: first };
    const from = source.imports.get(first);
    const target = from && modules.target(source.file, from);
    if (!target) return undefined;
    const names = [...(target.name ? [target.name] : []), ...rest];
    // from . import views, then views.orders.OrderView: a package of modules.
    let { file } = target;
    while (names.length > 1) {
      const inner = modules.target(file, { module: ".", name: names[0] });
      if (!inner || inner.name) break;
      file = inner.file;
      names.shift();
    }
    return names.length === 1 && file !== source.file ? follow(load(file), names[0], [...seen, here]) : undefined;
  };

  const routes = new Map<string, AppRoute>();
  const unread: string[] = [];
  const add = (methods: Iterable<string>, path: string, source: string) => {
    for (const method of methods) if (!routes.has(`${method} ${path}`)) routes.set(`${method} ${path}`, { method, path, source });
  };

  /** A class with the ones it is made from, its own first. */
  const lineage = (source: Source, name: string, seen: string[] = []): Array<{ name: string; body: Statement[] }> => {
    const found = follow(source, name);
    const own = found?.source.classes.get(found.name);
    if (!found || !own) return [{ name: name.split(".").pop()!, body: [] }];
    if (seen.includes(found.name)) return [];
    return [{ name: found.name, body: own.body }, ...own.bases.flatMap((base) => lineage(found.source, base, [...seen, found.name]))];
  };
  type Lineage = ReturnType<typeof lineage>;
  const defined = (classes: Lineage) => classes.flatMap(({ body }) => {
    const list: Array<{ name: string; decorators: Statement[]; line: number }> = [];
    let decorators: Statement[] = [];
    for (const statement of body) {
      const { nodes } = statement;
      if (isOp(nodes[0], "@")) {
        decorators.push(statement);
        continue;
      }
      const at = isName(nodes[0], "async") ? 1 : 0;
      if (isName(nodes[at], "def") && nodes[at + 1]) list.push({ name: nodes[at + 1].value, decorators, line: statement.line });
      decorators = [];
    }
    return list;
  });
  const setting = (classes: Lineage, name: string): Node[] | undefined => {
    for (const { body } of classes) for (const statement of body) {
      const given = assignment(statement);
      if (given?.name === name) return given.value;
    }
    return undefined;
  };
  /** The methods a class was told to take only. */
  const allowed = (classes: Lineage) => {
    const names = setting(classes, "http_method_names")?.[0]?.items.map((node) => node.value.toUpperCase()).filter((value) => /^[A-Z]+$/.test(value));
    return (method: string) => !names?.length || names.includes(method);
  };
  const viewMethods = (classes: Lineage): string[] => {
    const own = [...defined(classes).map((item) => item.name).filter((name) => HTTP.has(name)).map((name) => name.toUpperCase()), ...classes.flatMap(({ name }) => BASES[name] ?? PACKAGE_VIEWS[name] ?? [])];
    return [...new Set(own.length ? own : ["GET"])].filter(allowed(classes));
  };

  /** @api_view(["GET"]), @require_POST, @require_http_methods([...]). */
  const functionMethods = (decorators: readonly Statement[]): string[] => {
    for (const { nodes } of decorators) {
      const name = dotted(nodes, 1)?.name.split(".").pop();
      if (name === "require_GET" || name === "require_safe") return ["GET"];
      if (name === "require_POST") return ["POST"];
      if (name === "api_view" || name === "require_http_methods") {
        const list = nodes.flatMap((node) => (isGroup(node, "(") ? node.items : [])).find((node) => isGroup(node));
        return list?.items.filter((node) => node.kind === "text").map((node) => node.value.toUpperCase()) ?? ["GET"];
      }
    }
    return ["GET"];
  };

  /** What a router makes of a viewset. */
  const registered = (source: Source, router: { kind: string; slash: boolean; registered: Array<{ list: Node; line: number }> }, prefix: string) => {
    const end = router.slash ? "/" : "";
    if (router.kind === "DefaultRouter") add(["GET"], joined(prefix), `${source.file}:1`);
    for (const { list, line } of router.registered) {
      const where = `${source.file}:${line}`;
      const { positional, named } = argumentsOf(list);
      const path = textOf(positional[0] ?? named.get("prefix"));
      const view = dotted(positional[1] ?? named.get("viewset") ?? []);
      if (path === undefined || !view) {
        unread.push(where);
        continue;
      }
      const classes = lineage(source, view.name);
      const own = defined(classes);
      const actions = new Set([...own.map((item) => item.name), ...classes.flatMap(({ name }) => ACTIONS[name] ?? [])]);
      const may = allowed(classes);
      const lookup = textOf(setting(classes, "lookup_url_kwarg")) ?? textOf(setting(classes, "lookup_field")) ?? "pk";
      const base = `${prefix}${fromPattern(path)}`;
      const at = (...parts: string[]) => joined([base, ...parts].filter(Boolean).join("/").replace(/\/$/, ""), end);
      for (const [pairs, target] of [[LIST, at()], [DETAIL, at(`:${lookup}`)]] as const) add(pairs.filter(([method, action]) => actions.has(action) && may(method)).map(([method]) => method), target, where);
      for (const { name, decorators, line: actionLine } of own) {
        for (const { nodes } of decorators) {
          const called = dotted(nodes, 1);
          if (called?.name.split(".").pop() !== "action" || !isGroup(nodes[called.end], "(")) continue;
          const { named: given } = argumentsOf(nodes[called.end]);
          const detail = given.get("detail")?.some((node) => isName(node, "True")) ?? false;
          const methods = given.get("methods")?.[0]?.items.filter((node) => node.kind === "text").map((node) => node.value.toUpperCase()) ?? ["GET"];
          // @archive.mapping.delete: another method of the same address.
          const mapped = own.flatMap((item) => item.decorators).flatMap(({ nodes: inner }) => dotted(inner, 1)?.name.split(".") ?? []).join(".").matchAll(new RegExp(`\\b${name}\\.mapping\\.(\\w+)`, "g"));
          const found = follow(source, view.name);
          add([...methods, ...[...mapped].map((match) => match[1].toUpperCase())].filter(may), at(...(detail ? [`:${lookup}`] : []), fromPattern(textOf(given.get("url_path")) ?? name)), found ? `${found.source.file}:${actionLine}` : where);
        }
      }
    }
  };

  const visitModule = (file: string, prefix: string, seen: readonly string[]) => {
    if (seen.includes(file)) return;
    const source = load(file);
    for (const value of source.lists.get("urlpatterns") ?? []) visitList(source, value, prefix, [...seen, file]);
  };
  /** A value that is a list of patterns, or several joined with +. */
  const visitList = (source: Source, value: readonly Node[], prefix: string, seen: readonly string[]): void => {
    for (const part of split(value, "+")) {
      const call = callOf(part);
      if (part.length === 1 && isGroup(part[0])) {
        for (const entry of split(part[0].items)) {
          if (isOp(entry[0], "*")) visitList(source, entry.slice(1), prefix, seen);
          else visitEntry(source, entry, prefix, seen);
        }
      } else if (call && /(^|\.)(i18n_patterns|format_suffix_patterns)$/.test(call.name)) {
        for (const argument of argumentsOf(call.list).positional) visitList(source, argument.length === 1 && isGroup(argument[0], "[") ? argument : [{ kind: "[", value: "", items: argument, start: 0, end: 0, line: argument[0].line }], prefix, seen);
      } else if (call && /(^|\.)(static|staticfiles_urlpatterns)$/.test(call.name)) {
        // Files Django serves itself while debugging.
      } else visitName(source, part, prefix, seen);
    }
  };
  /** router.urls, or a list with a name. */
  const visitName = (source: Source, value: readonly Node[], prefix: string, seen: readonly string[]) => {
    const name = dotted(value)?.name;
    const found = name && follow(source, name.replace(/\.(urls|urlpatterns)$/, ""));
    const router = found && found.source.routers.get(found.name);
    const here = found && `${found.source.file} ${found.name}`;
    if (here && seen.includes(here)) return;
    if (router) registered(found.source, router, prefix);
    else if (found && found.source.lists.has(found.name)) for (const list of found.source.lists.get(found.name)!) visitList(found.source, list, prefix, [...seen, here!]);
    else if (value.length) unread.push(`${source.file}:${value[0].line}`);
  };

  const visitEntry = (source: Source, entry: readonly Node[], prefix: string, seen: readonly string[]) => {
    const where = `${source.file}:${entry[0].line}`;
    const call = callOf(entry);
    const kind = call?.name.split(".").pop();
    if (!call || !kind || !/^(path|re_path|url)$/.test(kind)) {
      visitName(source, entry, prefix, seen);
      return;
    }
    const { positional, named } = argumentsOf(call.list);
    const [route, view] = [positional[0] ?? named.get("route"), positional[1] ?? named.get("view")];
    const text = textOf(route);
    if (!view) {
      unread.push(where);
      return;
    }
    // path(settings.ADMIN_URL, admin.site.urls): the address is a setting.
    if (/(^|\.)site\.urls$/.test(dotted(view)?.name ?? "")) {
      add(["GET"], joined(prefix, `${fromConverter(text ?? "admin/").replace(/\/?$/, "/")}{*path}`), where);
      return;
    }
    if (text === undefined) {
      unread.push(where);
      return;
    }
    const address = `${prefix}${kind === "path" ? fromConverter(text) : fromPattern(text)}`;
    const included = callOf(view);
    if (included && /(^|\.)include$/.test(included.name)) {
      const [given] = argumentsOf(included.list).positional;
      // include(("shop.urls", "shop")) and include((patterns, "shop")): the second is a name.
      const first = given?.length === 1 && isGroup(given[0], "(") ? split(given[0].items)[0] : given;
      const module = textOf(first);
      const file = module === undefined ? undefined : modules.file(module);
      if (file) visitModule(file, address, seen);
      else if (module !== undefined) {
        // A package's own URLs: one entry until stage 1 names them.
        add(["GET"], joined(address, "{*path}"), where);
      } else if (first) {
        const target = source.imports.get(first[0].value);
        const own = first.length === 1 && target ? modules.target(source.file, target) : undefined;
        if (own && !own.name) visitModule(own.file, address, seen);
        else visitList(source, first, address, seen);
      }
      return;
    }
    // cache_page(60)(OrderView.as_view()) and login_required(orders): what is inside.
    let inner = [...view];
    while (isGroup(inner[inner.length - 1], "(") && !/(^|\.)as_view$/.test(dotted(inner)?.name ?? "")) inner = [...(split(inner[inner.length - 1].items)[0] ?? [])];
    const name = dotted(inner);
    if (!name) {
      unread.push(where);
      return;
    }
    if (!name.name.endsWith(".as_view")) {
      const found = follow(source, name.name);
      add(found ? functionMethods(found.source.functions.get(found.name) ?? []) : PACKAGE_VIEWS[name.name.split(".").pop()!] ?? ["GET"], joined(address), where);
      return;
    }
    const classes = lineage(source, name.name.slice(0, -".as_view".length));
    // OrderViewSet.as_view({"get": "list"})
    const actions = inner[name.end]?.items.find((node) => isGroup(node, "{"));
    add(actions ? split(actions.items).flatMap((part) => (part[0].kind === "text" ? [part[0].value.toUpperCase()] : [])).filter(allowed(classes)) : viewMethods(classes), joined(address), where);
  };

  const start = root && modules.file(root);
  if (start) visitModule(start, "", []);
  const order = (a: AppRoute, b: AppRoute) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.method < b.method ? -1 : 1);
  return { routes: [...routes.values()].sort(order), unread: [...new Set(unread)] };
}

/** Values of these settings that are written as a text, by file: ROOT_URLCONF = "shop.urls". */
export function writtenSettings(files: ReadonlyMap<string, string>, name: string): string[] {
  const found: string[] = [];
  for (const [file, text] of files) {
    if (!file.endsWith(".py") || !text.includes(name)) continue;
    for (const statement of allStatements(parsePython(text))) {
      const given = assignment(statement);
      const value = given?.name === name ? textOf(given.value) : undefined;
      if (value !== undefined) found.push(value);
    }
  }
  return found;
}
