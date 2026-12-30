import { createHash } from "node:crypto";
import type { Finding } from "../../../verify/types";
import { BEHAVIOUR, ListedRoute } from "../../behaviour";
import { routeOf } from "../../routes";
import { ADOPTION_FILE, finding } from "../../stack";
import { fromConverter, fromPattern } from "./routes";

/*
 * What a Django project says about itself while it runs: its URL patterns, its
 * tables, the migrations it has applied and its settings. Stage 1 records them
 * from the old code, beside its answers, and the later stages compare: a table
 * with another name, a pattern that is gone or a permission that is no longer
 * the default may be something no behaviour test asks for. It is names, types
 * and hashes of values; the file is committed.
 */

export interface ServedUrl {
  path: string;
  /** Null when a view does not say its methods. */
  methods: string[] | null;
  /** Who may ask, as a view of Django REST framework declares it: "permission_classes IsOwner, IsOpen". */
  access?: string[];
}

export interface Facts {
  urls: ServedUrl[];
  /** Columns, constraints, indexes, functions and the like, one line each. */
  database: string[];
  /** app.name of every migration that is applied. */
  migrations: string[];
  /** Content types and permissions, which groups and the admin refer to. */
  permissions: string[];
  /** By name, REST_FRAMEWORK.DEFAULT_PERMISSION_CLASSES: a hash of the value. */
  settings: Record<string, string>;
  middleware: string[];
  /** Those of packages: the project's own have other places afterwards. */
  apps: string[];
}

/* -------------------------------------------------------- asked in Python */

const MARK = "praxis-adopt-facts:";

const HEAD = `
import json, os, re
from django.conf import settings
HERE = os.path.realpath(os.getcwd())
def own(name):
    top = name.split(".")[0]
    return os.path.isdir(os.path.join(HERE, top)) or os.path.isfile(os.path.join(HERE, top + ".py"))
def tell(value):
    print("\\n${MARK}" + json.dumps(value))
`;

const URLS = `
from django.urls import get_resolver
def called(item):
    # IsOwner | IsStaff is an object that holds the two.
    if hasattr(item, "operator_class"):
        inner = [called(getattr(item, name)) for name in ("op1_class", "op2_class") if hasattr(item, name)]
        return item.operator_class.__name__ + "(" + ", ".join(inner) + ")"
    return getattr(item, "__name__", type(item).__name__)
def access(view, given):
    kinds = ("authentication_classes", "permission_classes", "throttle_classes")
    return [kind + " " + ", ".join(called(item) for item in given.get(kind, getattr(view, kind))) for kind in kinds if hasattr(view, kind)]
def walk(patterns, parts, found):
    for item in patterns:
        rule = item.pattern
        route = getattr(rule, "_route", None)
        here = parts + [["path", route] if route is not None else ["pattern", str(getattr(rule, "_regex", rule))]]
        inner = getattr(item, "url_patterns", None)
        if inner is not None:
            if getattr(item, "app_name", None) == "admin":
                found.append({"parts": here + [["path", "<path:path>"]], "methods": ["GET"]})
            else:
                walk(inner, here, found)
            continue
        view = getattr(item.callback, "cls", None) or getattr(item.callback, "view_class", None)
        actions = getattr(item.callback, "actions", None)
        allowed = getattr(view, "http_method_names", [])
        methods = list(actions) if actions else [name for name in allowed if hasattr(view, name)] if view else None
        found.append({"parts": here, "methods": methods and sorted(name.upper() for name in methods if name in allowed and name not in ("head", "options")), "access": access(view, getattr(item.callback, "initkwargs", {}))})
    return found
`;

const DATABASE = `
from django.db import connection
QUERIES = {
    "column": """SELECT format('%s.%s %s%s%s%s', c.relname, a.attname, format_type(a.atttypid, a.atttypmod), CASE WHEN a.attnotnull THEN ' not null' ELSE '' END,
        CASE WHEN a.attidentity <> '' THEN ' identity ' || a.attidentity::text ELSE '' END, coalesce(' default ' || pg_get_expr(d.adbin, d.adrelid), ''))
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
        WHERE a.attnum > 0 AND NOT a.attisdropped AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND {own}""",
    "constraint": "SELECT format('%s on %s: %s', conname, conrelid::regclass, pg_get_constraintdef(x.oid)) FROM pg_constraint x JOIN pg_namespace n ON n.oid = x.connamespace WHERE contype <> 'n' AND {own}",
    "index": "SELECT indexdef FROM pg_indexes JOIN pg_namespace n ON n.nspname = schemaname WHERE {own}",
    "view": "SELECT viewname || ': ' || definition FROM pg_views JOIN pg_namespace n ON n.nspname = schemaname WHERE {own}",
    "function": "SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.prokind IN ('f', 'p') AND NOT EXISTS (SELECT 1 FROM pg_depend e WHERE e.objid = p.oid AND e.deptype = 'e') AND {own}",
    "trigger": "SELECT pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE NOT t.tgisinternal AND {own}",
    "policy": "SELECT format('%s on %s for %s to %s using %s check %s', policyname, tablename, cmd, roles, qual, with_check) FROM pg_policies JOIN pg_namespace n ON n.nspname = schemaname WHERE {own}",
    "sequence": "SELECT sequencename || ' ' || data_type::text FROM pg_sequences JOIN pg_namespace n ON n.nspname = schemaname WHERE {own}",
    "type": "SELECT t.typname || ': ' || string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE {own} GROUP BY t.typname",
    "extension": "SELECT extname FROM pg_extension",
}
def ask(sql):
    with connection.cursor() as cursor:
        cursor.execute(sql.replace("{own}", "n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')"))
        return sorted(str(row[0]) for row in cursor.fetchall())
def rows(table, column):
    return ask("SELECT " + column + " FROM " + table) if table in connection.introspection.table_names() else []
`;

const SETTINGS = `
import datetime, enum, hashlib, inspect
def plain(value):
    if isinstance(value, dict):
        return {str(key): plain(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(item) for item in value]
    if isinstance(value, (set, frozenset)):
        return sorted(json.dumps(plain(item), sort_keys=True) for item in value)
    if isinstance(value, bool) or value is None or isinstance(value, (int, float)):
        return value
    if isinstance(value, os.PathLike) or isinstance(value, str):
        text = os.fspath(value).replace(HERE, ".")
        # Where a class of the project is may change; which one it is may not.
        return ":" + text.split(".")[-1] if re.fullmatch(r"[A-Za-z_]\\w*(\\.[A-Za-z_]\\w*)+", text) and own(text) else text
    if isinstance(value, datetime.timedelta):
        return ["seconds", value.total_seconds()]
    if isinstance(value, enum.Enum):
        return value.name
    if inspect.isclass(value) or inspect.isfunction(value):
        return ":" + value.__qualname__
    if isinstance(value, re.Pattern):
        return value.pattern
    # A translated text and the like; an object is known by its class.
    return str(value) if type(value).__str__ is not object.__str__ and " at 0x" not in str(value) else type(value).__name__
def flat(name, value, found, depth=0):
    if isinstance(value, dict) and value and depth < 3:
        for key, item in value.items():
            flat(name + "." + key, item, found, depth + 1)
    else:
        found[name] = hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:16]
def described():
    found = {}
    for name in dir(settings):
        if not name.isupper() or name in ("INSTALLED_APPS", "MIDDLEWARE"):
            continue
        given = getattr(settings, name)
        # LOCAL_APPS = [...], which INSTALLED_APPS is made of: that one is what counts.
        if isinstance(given, (list, tuple)) and given and all(isinstance(item, str) and item in settings.INSTALLED_APPS for item in given):
            continue
        value = plain(given)
        if name == "TEMPLATES":
            value = [{key: item for key, item in engine.items() if key != "DIRS"} for engine in value]
        flat(name, value, found)
    return found
`;

export type Question = "urls" | "facts";
const ANSWERS: Readonly<Record<Question, string>> = {
  urls: `${HEAD}${URLS}\ntell({"urls": walk(get_resolver().url_patterns, [], [])})\n`,
  facts: `${HEAD}${URLS}${DATABASE}${SETTINGS}
tell({
    "urls": walk(get_resolver().url_patterns, [], []),
    "database": [kind + " " + line for kind, sql in QUERIES.items() for line in ask(sql)],
    "migrations": rows("django_migrations", "app || '.' || name"),
    "permissions": rows("django_content_type", "app_label || '.' || model") + (rows("auth_permission", "(SELECT app_label FROM django_content_type c WHERE c.id = content_type_id) || '.' || codename")),
    "settings": described(),
    "middleware": [str(plain(name)) for name in settings.MIDDLEWARE],
    "apps": [str(name) for name in settings.INSTALLED_APPS if not own(str(name))],
})
`,
};

/** Fails when the models of the project's own apps are not what their migrations say. */
const MODELS = `
import os
from django.apps import apps
from django.core.management import call_command
here = os.path.realpath(os.getcwd()) + os.sep
labels = [item.label for item in apps.get_app_configs() if os.path.realpath(item.path).startswith(here) and "site-packages" not in item.path]
if labels:
    call_command("makemigrations", *labels, check_changes=True, dry_run=True, interactive=False)
`;

/** What runs a piece of Python with the project's settings, in its own environment. */
const shell = (code: string) => ["python", "manage.py", "shell", "--no-imports", "--verbosity", "0", "--command", code];
export const askingFor = (question: Question): string[] => shell(ANSWERS[question]);
export const modelsCheck = (): string[] => shell(MODELS);

/* ------------------------------------------------------------- the answer */

interface RawUrl {
  parts: Array<["path" | "pattern", string]>;
  methods: string[] | null;
  access?: string[];
}

const pathOf = (parts: RawUrl["parts"]) => `/${parts.map(([kind, text]) => (kind === "path" ? fromConverter(text) : fromPattern(text))).join("").replace(/^\/+/, "")}`.replace(/\/{2,}/g, "/");

export function parseAnswer(output: string): Facts | undefined {
  const line = output.split("\n").reverse().find((item) => item.startsWith(MARK));
  if (!line) return undefined;
  const raw = JSON.parse(line.slice(MARK.length)) as Omit<Facts, "urls"> & { urls: RawUrl[] };
  return { ...raw, urls: raw.urls.map(({ parts, methods, access }) => ({ path: pathOf(parts), methods, ...(access?.length ? { access } : {}) })) };
}

/** What two runs agree on: a key that is made at random when the process starts says nothing. */
export const steady = (first: Facts, second: Facts): Facts => ({ ...first, settings: Object.fromEntries(Object.entries(first.settings).filter(([name, hash]) => second.settings[name] === hash)) });

/* ------------------------------------------------------------- the routes */

/** GET /api/orders.json beside GET /api/orders/: Django REST framework's own second address of a route. */
const isSuffix = (path: string) => /\.:format\/?$|:format\/?$|:drf_format_suffix\/?$/.test(path);

/** Patterns the running project serves and the list of routes lacks. */
export function unlistedRoutes({ urls }: Pick<Facts, "urls">, routes: readonly ListedRoute[]): Finding[] {
  const missing = new Set<string>();
  const shape = (path: string) => path.replace(/[:*][A-Za-z_]\w*/g, "x");
  for (const { path, methods } of urls) {
    if (isSuffix(path)) continue;
    // Any listed route for a view that does not say which methods it takes.
    if (!methods) {
      if (!routes.some((route) => routeOf([{ ...route, method: "ALL" }], "GET", shape(path)))) missing.add(`GET ${path}`);
    } else for (const method of methods) if (!routeOf(routes, method, shape(path))) missing.add(`${method} ${path}`);
  }
  if (missing.size === 0) return [];
  const list = [...missing].sort();
  return [finding("route-unlisted", `The running project serves ${list.length === 1 ? "a route" : `${list.length} routes`} the list does not have:\n${list.slice(0, 40).join("\n")}${list.length > 40 ? `\nand ${list.length - 40} more` : ""}`, `Add ${list.length === 1 ? "it" : "them"} to "routes" in ${ADOPTION_FILE}, and test ${list.length === 1 ? "it" : "each"} in ${BEHAVIOUR}. One that can only be refused here gets a "note" that says why.`, ADOPTION_FILE)];
}

/* ---------------------------------------------------------- the comparison */

/** What Praxis's own app adds to the database, from stage 3 on. */
const PRAXIS_TABLE = /\bidempotency_keys\b/;
const PRAXIS_MIGRATION = "core.0001_idempotency_keys";

/** They say where the code is, which is what the adoption changes; or they are Praxis's own. */
const MAY_CHANGE = /^(ROOT_URLCONF|WSGI_APPLICATION|ASGI_APPLICATION|SETTINGS_MODULE|BASE_DIR|STATICFILES_DIRS|LOCALE_PATHS|FIXTURE_DIRS|TEST_RUNNER|DATABASES\.\w+\.(NAME|USER|PASSWORD|HOST|PORT|TEST)(\..*)?|SPECTACULAR_SETTINGS\.(TITLE|DESCRIPTION|VERSION|SERVERS|ENUM_NAME_OVERRIDES)(\..*)?)$/;
/** New settings that change what the application does. The behaviour tests show what the first two do. */
const MAY_COME = /^REST_FRAMEWORK\.(EXCEPTION_HANDLER|DEFAULT_SCHEMA_CLASS)$/;
const MATTERS = /^(CORS|CSRF|CSP|SECURE|SESSION|REST_|SIMPLE_JWT|AXES|RATELIMIT|DATABASES|CACHES|STORAGES)|LIMIT|TIMEOUT|LIFETIME|MAX_AGE/;
/** What config/errors.py is called: it gives the routes that were there to the handler they had. */
const ERROR_HANDLER = ":exception_handler";
/** The hash of a setting that is a text, as the project itself makes it. */
export const settingHash = (text: string): string => createHash("sha256").update(JSON.stringify(text)).digest("hex").slice(0, 16);
/** Answers the health probes, which are new addresses, and passes on every other request. */
const PROBES = ":HealthProbeMiddleware";

export interface AcceptedSetting {
  name: string;
  reason: string;
}

const listed = (items: readonly string[], most = 12) => `${items.slice(0, most).join("\n")}${items.length > most ? `\nand ${items.length - most} more` : ""}`;

/** What is not as the old code had it. `moved` from stage 3 on, when Praxis's app is part of the project. */
export function compareFacts(old: Facts, now: Facts, { moved, accepted }: { moved: boolean; accepted: readonly AcceptedSetting[] }): Finding[] {
  const findings: Finding[] = [];
  const less = (left: readonly string[], right: readonly string[]) => {
    const there = new Set(right);
    return left.filter((item) => !there.has(item));
  };

  // The tables, on an empty database.
  const [gone, added] = [less(old.database, now.database), less(now.database, old.database).filter((line) => !(moved && PRAXIS_TABLE.test(line)))];
  if (gone.length || added.length) {
    findings.push(finding("schema-changed", `The migrations no longer make the database the old code made.${gone.length ? `\nGone:\n${listed(gone)}` : ""}${added.length ? `\nNew:\n${listed(added)}` : ""}`, "An app that moved keeps its label in apps.py, its db_table names and its migrations. A change of the tables is a change of its own, after the adoption."));
  }
  const [lost, fresh] = [less(old.migrations, now.migrations), less(now.migrations, old.migrations).filter((name) => !(moved && name === PRAXIS_MIGRATION))];
  if (lost.length || fresh.length) {
    findings.push(finding("migration-history", `A live database has recorded other migrations than the ones the code has now.${lost.length ? `\nIt has these, and the code does not: ${lost.slice(0, 20).join(", ")}` : ""}${fresh.length ? `\nIt would run these: ${fresh.slice(0, 20).join(", ")}` : ""}`, "Django records a migration as its app's label and its file's name. Give an app that moved the label it had (label = \"...\" in its AppConfig), keep the names of the files, and add no migration in the adoption."));
  }
  const rights = [...less(old.permissions, now.permissions).map((name) => `${name} is gone`), ...less(now.permissions, old.permissions).map((name) => `${name} is new`)];
  if (rights.length && !lost.length) findings.push(finding("permissions-changed", `The content types or permissions are not what they were, and groups and users have them by name:\n${listed(rights)}`, "Keep the label of every app, the name of every model and the permissions of its Meta."));

  // Every address.
  const shape = (path: string) => path.replace(/([:*])[A-Za-z_]\w*/g, "$1");
  const served = new Map<string, Set<string> | null>();
  for (const { path, methods } of now.urls) {
    const known = served.get(shape(path));
    served.set(shape(path), !methods || known === null ? null : new Set([...(known ?? []), ...methods]));
  }
  const unserved = old.urls.flatMap(({ path, methods }) => {
    const current = served.get(shape(path));
    if (current === undefined) return [path];
    const missing = current === null ? [] : (methods ?? []).filter((method) => !current.has(method));
    return missing.length ? [`${missing.join(", ")} ${path}`] : [];
  });
  if (unserved.length) findings.push(finding("route-gone", `These URL patterns of the old code are gone, though a client may use them:\n${listed([...new Set(unserved)].sort(), 30)}`, "Serve every path it served, with the same slash at its end and the same methods. A DefaultRouter also has a page at its root and an address with a suffix (/orders.json): keep the router, or write those too."));

  // Who may ask. A view that got another address is named above.
  const opened = old.urls.flatMap(({ path, methods, access }) => {
    const same = now.urls.filter((item) => shape(item.path) === shape(path) && (!methods || !item.methods || methods.some((method) => item.methods!.includes(method))));
    if (!access || same.length === 0) return [];
    return access.filter((rule) => same.some((item) => !item.access?.includes(rule))).map((rule) => {
      const [kind, ...names] = rule.split(" ");
      const is = same.flatMap((item) => item.access ?? []).find((item) => item.startsWith(`${kind} `) && item !== rule);
      return `${path}: ${kind} was ${names.join(" ") || "empty"} and is ${is?.slice(kind.length + 1) || "empty"}`;
    });
  });
  if (opened.length) findings.push(finding("access-changed", `Who may ask for these addresses is not declared as it was:\n${listed([...new Set(opened)].sort(), 30)}`, "Give each view the classes it had, also where they look wrong: tell the person, and change them after the adoption, as a change of its own."));

  // The settings.
  const reasons = new Map(accepted.map(({ name, reason }) => [name, reason]));
  const used = new Set<string>();
  const covered = (name: string) => {
    const key = [...reasons.keys()].find((item) => name === item || name.startsWith(`${item}.`));
    if (key) used.add(key);
    return key !== undefined;
  };
  const changed = [
    ...Object.keys(old.settings).filter((name) => !MAY_CHANGE.test(name) && now.settings[name] !== old.settings[name] && !(moved && name === "REST_FRAMEWORK.EXCEPTION_HANDLER" && now.settings[name] === settingHash(ERROR_HANDLER))).map((name) => [name, name in now.settings ? "has another value" : "is gone"]),
    ...Object.keys(now.settings).filter((name) => !(name in old.settings) && MATTERS.test(name) && !MAY_COME.test(name) && !MAY_CHANGE.test(name) && !Object.keys(old.settings).some((item) => name.startsWith(`${item}.`))).map((name) => [name, "is new"]),
  ].filter(([name]) => !covered(name));
  if (changed.length) {
    const entry = JSON.stringify({ name: changed[0][0], reason: "…" });
    findings.push(finding("setting-changed", `Settings are not what they were, and no test may show what they do:\n${listed(changed.map(([name, what]) => `${name} ${what}`), 30)}`, `Give each the value it had. Praxis's own settings files are an example, not a rule for this project. If a change is meant, ask the person, then add it to "settingsChanged" in ${ADOPTION_FILE}; it becomes part of the decision record: ${entry}`));
  }
  const kept = now.middleware.filter((name) => old.middleware.includes(name));
  const extra = now.middleware.filter((name) => !old.middleware.includes(name) && name !== PROBES);
  if (JSON.stringify(kept) !== JSON.stringify(old.middleware) || extra.length) {
    if (!covered("MIDDLEWARE")) findings.push(finding("setting-changed", `MIDDLEWARE is not what it was: ${[...less(old.middleware, now.middleware).map((name) => `${name} is gone`), ...extra.map((name) => `${name} is new`)].join(", ") || "its order changed"}.`, `Keep every middleware the project had, in its order. Add core.http.health.HealthProbeMiddleware before them and no other of Praxis's: rate limits, limits of a body and headers the application did not have change what it does.`));
  }
  const apps = less(old.apps, now.apps);
  if (apps.length && !covered("INSTALLED_APPS")) findings.push(finding("setting-changed", `INSTALLED_APPS lost ${apps.join(", ")}.`, "Put them back: they have tables, commands or pages of their own."));
  const idle = [...reasons.keys()].filter((name) => !used.has(name));
  if (idle.length) findings.push(finding("accepted-unused", `"settingsChanged" has ${idle.join(", ")}, and no such change was seen.`, "Take it out, or correct the name to that of the finding.", ADOPTION_FILE));
  return findings;
}

/* -------------------------------------------------- beside the answers */

const FIELD = "project";

/** praxis.adoption.answers.json with the facts in it. */
export const withFacts = (answers: string, facts: Facts): string => `${JSON.stringify({ ...(JSON.parse(answers) as object), [FIELD]: facts }, null, 1)}\n`;

/** The two parts of it: what the shared code reads, and the facts. */
export function splitFacts(text: string): { answers: string; facts: Facts } {
  const { [FIELD]: facts, ...answers } = JSON.parse(text) as Record<string, unknown>;
  return { answers: JSON.stringify(answers), facts: facts as Facts };
}
