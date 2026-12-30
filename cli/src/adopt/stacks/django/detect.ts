import path from "node:path";
import type { PythonTool } from "../../../foundation/pythonTool";
import { CONFIG_FILE } from "../../../lifecycle/project";
import { deploymentFiles, folderBlockers } from "../../folder";
import { FRONTENDS, packagesIn } from "../../node";
import { committedSecrets, Project, projectName, readAlso, writtenAddresses } from "../../repository";
import { composeImage, databaseVariables, isAddressPart, ServerDetected } from "../../server";
import type { Blocker, Detection } from "../../stack";
import { hasDependencies, isWorkspace, lockedVersion, lockfileOf, MANIFEST, otherTool, reachesOutside, requirementsOf, toolOf, workspaceThatLists } from "./manifest";
import { allStatements, argumentsOf, assignment, callOf, dotted, importsOf, isGroup, isName, isOp, Modules, Node, parsePython, Statement, textOf } from "./python";
import { findRoutes, writtenSettings } from "./routes";

/*
 * Whether a repository is a Django API this release can adopt, and if not, why
 * and what to do. Adoption never upgrades a major version or changes the
 * framework, the database or the tool that installs the project.
 */

export interface DjangoApp {
  /** Its name in INSTALLED_APPS: shop.orders. */
  name: string;
  /** What its tables and its migrations are recorded under: orders. */
  label: string;
  /** Its folder: shop/orders. */
  folder: string;
}

export interface DjangoDetected extends ServerDetected {
  stack: "django";
  packageManager: PythonTool;
  versions: { django: string; djangorestframework: string; python: string };
  apps: DjangoApp[];
  /** Files something outside the code names by their place: an applied migration, the start command, the settings module, a variable that holds a class. */
  legacyModules: string[];
  /** DJANGO_SETTINGS_MODULE of the application as it is started; null when nothing says it. */
  settings: string | null;
  /** Commands that make a first account, which no API route does. */
  accounts: string[];
  /** It has a README of its own, which Praxis then leaves alone. */
  readme: boolean;
}

const WANTED_DJANGO = 6;
/** Files outside *.py that say how the project is started. */
const SCRIPTS = /(^|\/)(start|run|serve|server|web|entrypoint|docker-entrypoint|celery\w*|worker)[\w.-]*$|\.sh$|(^|\/)([^/]*Dockerfile[^/]*|Makefile|[Jj]ustfile)$/;
const isScript = (file: string) => SCRIPTS.test(file) && !/\.(py|md|html|css|js|json|ya?ml|toml|txt)$/.test(file);

const isTest = (file: string) => /(^|\/)(tests?|testing)\/|(^|\/)(test_[^/]*|[^/]*_test|tests|conftest|factories)\.py$/.test(file);
const isMigration = (file: string) => /(^|\/)migrations\/[^/.][^/]*\.py$/.test(file) && !file.endsWith("/__init__.py");
const isSettings = (file: string) => /(^|\/)settings(\/[^/]+|[\w-]*)\.py$/.test(file);
/** Settings for tests or one developer's computer: what they say is not about production. */
const isLocalSettings = (file: string) => /(test|local|dev|ci)\w*\.py$/i.test(file);

const usesDjango = (files: ReadonlyMap<string, string>) => /\bdjango\b/i.test(files.get("manage.py") ?? "") || requirementsOf(files).has("django");
export const claimsDjango = ({ files }: Project): boolean => usesDjango(files);
/** Folders below that have a manage.py, or a pyproject.toml with Django. */
export function djangoFolders({ files }: Project): string[] {
  const folders = new Set([...files.keys()].filter((file) => /\/(manage\.py|pyproject\.toml|requirements\.txt)$/.test(file)).map((file) => path.posix.dirname(file)));
  const found = [...folders].filter((folder) => usesDjango(new Map([...files].filter(([file]) => file.startsWith(`${folder}/`)).map(([file, text]) => [file.slice(folder.length + 1), text])))).sort();
  // backend/ with its backend/src/manage.py is one project.
  return found.filter((folder) => !found.some((other) => folder.startsWith(`${other}/`)));
}

/* ---------------------------------------------------- the code it reads */

/** Tokens of a file, with those in brackets and in the placeholders of texts, one list for each. */
function* lists(statements: readonly Statement[]): Generator<readonly Node[]> {
  function* inside(nodes: readonly Node[]): Generator<readonly Node[]> {
    yield nodes;
    for (const node of nodes) if (node.items.length) yield* inside(node.items);
  }
  for (const { nodes } of allStatements(statements)) yield* inside(nodes);
}

interface Variables {
  names: Set<string>;
  /** Those that hold a database address. */
  databases: Set<string>;
  /** Defaults that may name a class of the project, "shop.mail.Sender": a host may have set the variable to one. */
  defaults: Set<string>;
}

const VARIABLE = /^[A-Za-z_]\w*$/;
/** The environment variables a file reads: os.environ, os.getenv, django-environ, python-decouple and dj-database-url. */
function variablesIn(statements: readonly Statement[], { names, databases, defaults }: Variables): void {
  const readers = new Set<string>();
  for (const statement of allStatements(statements)) {
    for (const { local, module, name } of importsOf(statement)) if (/^(decouple|environs|environ)$/.test(module) && name && /^(config|env)$/.test(name)) readers.add(local);
    const given = assignment(statement);
    if (given && /(^|\.)(Env|FileAwareEnv|Config|AutoConfig)$/.test(dotted(given.value)?.name ?? "")) readers.add(given.name);
  }
  if ([...allStatements(statements)].some((statement) => importsOf(statement).some(({ module, name }) => /settings|base/.test(module) && (name === "env" || name === "*")))) readers.add("env");
  for (const nodes of lists(statements)) {
    nodes.forEach((node, index) => {
      if (node.kind !== "name" || isOp(nodes[index - 1], ".")) return;
      const callee = dotted(nodes, index)!;
      const list = nodes[callee.end];
      const [first, ...rest] = callee.name.split(".");
      const last = rest[rest.length - 1] ?? first;
      const own = /^(os\.)?environ$/.test(callee.name) && isGroup(list, "[") ? textOf(list.items)
        : isGroup(list, "(") && (/^(os\.)?(environ\.(get|pop|setdefault)|getenv)$/.test(callee.name) || (readers.has(first) && last !== "read_env")) ? textOf(argumentsOf(list).positional[0] ?? argumentsOf(list).named.get("var")) : undefined;
      if (own && VARIABLE.test(own)) {
        names.add(own);
        const { positional, named } = isGroup(list, "(") ? argumentsOf(list) : { positional: [], named: new Map<string, Node[]>() };
        const fallback = textOf(named.get("default") ?? positional[1]);
        if (fallback && /^[A-Za-z_]\w*(\.[A-Za-z_]\w*)+$/.test(fallback)) defaults.add(fallback);
        if (readers.has(first) && /^(db|db_url|dj_db_url|database_url)$/.test(last)) databases.add(own);
      }
      if (isGroup(list, "(") && /(^|\.)(Env|FileAwareEnv)$/.test(callee.name)) for (const name of argumentsOf(list).named.keys()) names.add(name);
      if (isGroup(list, "(") && /^dj_database_url\.(config|parse)$/.test(callee.name)) {
        const variable = textOf(argumentsOf(list).named.get("env")) ?? "DATABASE_URL";
        const found = new Set<string>(callee.name.endsWith("config") ? [variable] : []);
        variablesIn([{ nodes: list.items, line: list.line }], { names, databases: found, defaults });
        for (const inner of lists([{ nodes: list.items, line: list.line }])) for (const item of inner) if (callee.name.endsWith("parse") && item.kind === "text" && names.has(item.value)) found.add(item.value);
        for (const name of found) { names.add(name); databases.add(name); }
      }
    });
  }
}

/** The apps of the project: folders with an AppConfig, tables or migrations. A folder with abstract models only is none. */
function findApps(files: ReadonlyMap<string, string>): DjangoApp[] {
  const folders = new Set([...files.keys()].map((file) => /^(.+)\/(?:apps\.py|models\.py|models\/[^/]+\.py|migrations\/[^/]+\.py)$/.exec(file)).filter((match) => match && (!/\/models(\/[^/]+)?\.py$/.test(match[0]) || hasTables(files.get(match[0])!))).map((match) => match![1]).filter((folder) => !isTest(`${folder}/`)));
  return [...folders].sort().map((folder) => {
    let name: string | undefined;
    let label: string | undefined;
    for (const statement of parsePython(files.get(`${folder}/apps.py`) ?? "")) {
      if (!isName(statement.nodes[0], "class")) continue;
      for (const item of statement.body ?? []) {
        const given = assignment(item);
        if (given?.name === "name") name ??= textOf(given.value);
        if (given?.name === "label") label ??= textOf(given.value);
      }
    }
    const dottedName = name ?? folder.split("/").join(".");
    return { name: dottedName, label: label ?? dottedName.split(".").pop()!, folder };
  });
}

/** Files of the project that its migrations import: they are asked for at that place for ever. */
function migrationImports(files: ReadonlyMap<string, string>, modules: Modules): string[] {
  const found = new Set<string>();
  for (const [file, text] of files) {
    if (!isMigration(file)) continue;
    for (const statement of allStatements(parsePython(text))) {
      for (const item of importsOf(statement)) {
        const target = modules.target(file, item);
        if (target && !/(^|\/)migrations\//.test(target.file)) found.add(target.file);
      }
    }
  }
  return [...found];
}

/* ------------------------------------------------------- how it is started */

const SERVERS = /\b(gunicorn|uvicorn|daphne|hypercorn|granian|waitress-serve)\b/;

/** Command lines of the hosting files that start a web server or a worker, with the file each is in. Production's first. */
export function hostingCommands(files: ReadonlyMap<string, string>): Array<{ file: string; line: string }> {
  const found: Array<{ file: string; line: string }> = [];
  for (const [file, text] of files) {
    if (!isScript(file) && !/(^|\/)(Procfile|fly\.toml|render\.yaml|railway\.(json|toml)|app\.yaml|(docker-)?compose(\.[\w-]+)?\.ya?ml)$/.test(file)) continue;
    for (const raw of text.replace(/\\\r?\n\s*/g, " ").split("\n")) {
      const line = raw.replace(/(^|\s)#.*$/, "").trim();
      if (!SERVERS.test(line) && !/\bcelery\b.*\b(worker|beat)\b|\bmanage\.py\s+runserver\b/.test(line)) continue;
      // CMD ["gunicorn", "shop.wsgi"] and command: gunicorn shop.wsgi are the same command.
      const list = /\[(\s*"[^\]]*)\]/.exec(line)?.[1];
      const command = (list ? [...list.matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) => match[1]).join(" ") : line).replace(/^.*?(?=\b(?:gunicorn|uvicorn|daphne|hypercorn|granian|waitress-serve|celery|python3?\s+(?:-m\s+)?\S*manage\.py)\b)/, "").replace(/["']\s*,?$/, "").replace(/\s+/g, " ").trim();
      if (/^\S+\s+\S/.test(command) && !/^(gunicorn|uvicorn|daphne|hypercorn)\s*[=<>~]/.test(command)) found.push({ file, line: command });
    }
  }
  const rank = ({ file, line }: { file: string; line: string }) => (SERVERS.test(line) ? 0 : 10) + (/prod/i.test(file) ? 0 : /local|dev|test/i.test(file) ? 4 : file === "Procfile" ? 1 : 2);
  return found.sort((left, right) => rank(left) - rank(right) || (left.file < right.file ? -1 : left.file > right.file ? 1 : 0));
}

/** The command that starts it here: the host's own, on a port adopt chooses. */
function startCommand(hosting: ReadonlyArray<{ line: string }>, wsgi: string | undefined, packages: ReadonlySet<string>): { command: string; module?: string } {
  const line = hosting.map((item) => item.line).find((item) => SERVERS.test(item));
  if (line) {
    const module = /(?:^|\s)([A-Za-z_][\w.]*\.(?:wsgi|asgi)|[A-Za-z_][\w.]*(?=:[A-Za-z_]))/.exec(line)?.[1];
    const plain = line.replace(/\s*(?:&|\|\||;|>).*$/, "").replace(/\s--chdir[= ]\S+/g, "");
    const own = plain.replace(/\s(?:--bind|-b|--host|-h|--port|-p)[= ]\S+/g, "");
    const at = /^daphne/.test(plain) ? "-b 127.0.0.1 -p $PORT" : /^(uvicorn|granian)/.test(plain) ? "--host 127.0.0.1 --port $PORT" : /^waitress/.test(plain) ? "--listen=127.0.0.1:$PORT" : "--bind 127.0.0.1:$PORT";
    const [server, ...rest] = own.split(/\s+/);
    // uvicorn takes the module first or last; options before it keep it readable either way.
    return { command: [server, at, ...rest].join(" "), module };
  }
  if (wsgi && packages.has("gunicorn")) return { command: `gunicorn --bind 127.0.0.1:$PORT ${wsgi}`, module: wsgi };
  return { command: "python manage.py runserver 127.0.0.1:$PORT --noreload", module: wsgi };
}

/** The settings module a file gives DJANGO_SETTINGS_MODULE when nothing else does. */
export function defaultSettings(text: string | undefined): string | undefined {
  for (const nodes of lists(parsePython(text ?? ""))) {
    const at = nodes.findIndex((node) => node.kind === "text" && node.value === "DJANGO_SETTINGS_MODULE");
    const value = nodes.slice(at + 1).find((node) => node.kind === "text");
    if (at >= 0 && value) return value.value;
  }
  // os.environ["DJANGO_SETTINGS_MODULE"] = "shop.settings"
  return /environ\[["']DJANGO_SETTINGS_MODULE["']\]\s*=\s*["']([\w.]+)["']/.exec(text ?? "")?.[1];
}

/** A management command that makes a staff account, else Django's own when anything asks for staff. */
function accountCommands(files: ReadonlyMap<string, string>): string[] {
  const own = [...files].filter(([file, text]) => /\/management\/commands\/[a-z]\w*\.py$/.test(file) && /super_?user|admin/i.test(path.posix.basename(file)) && /create|ensure|make/i.test(path.posix.basename(file) + text)).map(([file]) => path.posix.basename(file, ".py")).sort();
  if (own.length) return [`python manage.py ${own[0]}`];
  const staff = [...files].some(([file, text]) => file.endsWith(".py") && !isTest(file) && /\bIsAdminUser\b|\bis_staff\b|\bis_superuser\b|\bstaff_member_required\b|\badmin\.site\.urls\b/.test(text));
  return staff ? ["python manage.py createsuperuser --noinput"] : [];
}

/** The prefix every command of the project gets. */
export const inTool = (tool: PythonTool, command: string): string => `${tool} run ${command}`;

/** Files Praxis's own layers hold: one there needs no second place. */
export const inLayers = (file: string): boolean => /^(config|modules)\/|^core\/(config\.py|platform\/|http\/|management\/|migrations\/)|^manage\.py$/.test(file);

/* -------------------------------------------------------------- all of it */

export async function detectDjango(project: Project): Promise<Detection<DjangoDetected>> {
  await readAlso(project, SCRIPTS);
  const { root, tree, place } = project;
  const files = new Map([...project.files].filter(([file]) => !/(^|\/)(\.venv|venv|site-packages)\//.test(file)));
  const { folder } = place;
  const requirements = requirementsOf(files);
  const code = new Map([...files].filter(([file]) => file.endsWith(".py")));
  const runtime = [...code].filter(([file]) => !isTest(file) && !isMigration(file));

  const blockers: Blocker[] = [];
  const block = (code_: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code: code_, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });

  // What else is in the folder.
  const others = djangoFolders({ ...project, files }).filter((other) => files.has(`${other}/manage.py`) && files.has("manage.py"));
  if (others.length || isWorkspace(files)) {
    block("several-applications", `${folder ? `${folder}/` : "The repository"} holds more than one project${others.length ? `: ${others.slice(0, 5).map((other) => `${other}/`).join(", ")}` : " (it is a uv workspace)"}. Praxis adopts one application, in a folder that holds nothing else.`, "Move the backend into a folder of its own first, with git mv, as a change of its own. Then adopt that folder: praxiflow adopt --check --project <folder>.");
  }
  const frontend = [...files.keys()].filter((file) => /(^|\/)package\.json$/.test(file)).flatMap((file) => Object.keys(FRONTENDS).filter((name) => packagesIn(files.get(file)).has(name)).map((name) => ({ file, name: FRONTENDS[name] })))[0];
  if (frontend) block("frontend-present", `${frontend.file} lists ${frontend.name}, so there is a frontend beside Django. This release adopts a Django API on its own.`, "Move the backend into a folder of its own first, with git mv, as a change of its own. Then adopt that folder: praxiflow adopt --check --project <folder>.", { file: frontend.file });
  if (folder) blockers.push(...folderBlockers(place, reachesOutside(files), workspaceThatLists));

  // Where Praxis's commands run.
  const manage = [...files.keys()].find((file) => /(^|\/)manage\.py$/.test(file));
  if (!files.has("manage.py")) block("manage-py", manage ? `manage.py is in ${path.posix.dirname(manage)}/. Praxis's commands run in one folder that has both manage.py and ${MANIFEST}.` : "There is no manage.py, which Praxis's commands use.", manage ? `Move the code so that both are in the same folder, as a change of its own.` : "Add the one django-admin startproject writes, with the project's settings module.", manage ? { file: manage } : {});

  // The tool that installs it.
  const tool = toolOf(tree.keys());
  const other = tool ? undefined : otherTool(tree.keys());
  if (!tool && other) block("package-tool", `The project is installed with ${other.name}. Praxis's Django projects are installed with PDM or uv, and adopting one keeps the tool it has.`, `Move to uv or PDM first, as a change of its own (uv init --bare, then uv add -r requirements.txt; pdm import), with ${MANIFEST} and the lockfile committed.`, { file: other.file });
  else if (!tool) block("no-lockfile", "There is no lockfile (uv.lock or pdm.lock), so two installs can differ.", "Run uv lock or pdm lock, and commit the file it writes.");
  else if (!hasDependencies(files)) block("dependencies-elsewhere", `${MANIFEST} has no list of dependencies under [project], so Praxis cannot add a missing package to it.`, "List them there first, as a change of its own.", { file: MANIFEST });

  // Versions. An upgrade across a major version changes behaviour, so it comes first and alone.
  const lock = tool ? await readLock(project, lockfileOf(tool)) : "";
  const version = (name: string) => lockedVersion(lock, name) ?? /\d[\w.]*/.exec(requirements.get(name)?.range ?? "")?.[0] ?? "";
  const django = version("django");
  const major = Number.parseInt(django, 10);
  if (!django && !blockers.length) block("django-version", `The version of Django cannot be read from ${MANIFEST} or the lockfile.`, `Name it there, such as "django>=${WANTED_DJANGO}.0,<${WANTED_DJANGO + 1}".`, { file: MANIFEST });
  else if (major > WANTED_DJANGO) block("django-version", `The project uses Django ${django}, which is newer than the Django ${WANTED_DJANGO} this version of Praxis writes code for.`, "Wait for a Praxis release that supports it.", { file: MANIFEST });
  else if (django && major !== WANTED_DJANGO) block("django-version", `The project uses Django ${django}. Adoption needs Django ${WANTED_DJANGO}.`, `Upgrade Django to ${WANTED_DJANGO} first, as a change of its own, and release it. Then run adopt again.`, { file: MANIFEST });
  if (!requirements.has("djangorestframework")) block("no-rest-framework", `The project does not use Django REST framework${requirements.has("django-ninja") ? "; it uses Django Ninja" : ""}. Praxis's Django backends are APIs built with it.`, "praxiflow adopt never changes a project's framework, so this project cannot be adopted as it is.");

  // The database.
  const settingsFiles = [...code].filter(([file, text]) => isSettings(file) || /^INSTALLED_APPS\s*[+=:]/m.test(text)).filter(([file]) => !isTest(file) || isSettings(file));
  const shared = settingsFiles.filter(([file]) => !isLocalSettings(file));
  const variables: Variables = { names: new Set(), databases: new Set(), defaults: new Set() };
  for (const [, text] of runtime) variablesIn(parsePython(text), variables);
  const engines = new Set(shared.flatMap(([, text]) => [...text.replace(/#.*$/gm, "").matchAll(/["']((?:django\.(?:contrib\.gis\.)?db\.backends|djongo|mssql|django_mongodb_backend)[\w.]*)["']/g)].map((match) => match[1])));
  const postgres = [...engines].some((engine) => /postg/.test(engine));
  const strange = [...engines].find((engine) => !/postg/.test(engine));
  const named = strange && (/mongo|djongo/.test(strange) ? "MongoDB" : /mysql/.test(strange) ? "MySQL" : /oracle/.test(strange) ? "Oracle" : /sqlite|spatialite/.test(strange) ? "SQLite" : /mssql/.test(strange) ? "SQL Server" : strange);
  const driver = ["psycopg", "psycopg2", "psycopg2-binary"].find((name) => requirements.has(name) || lockedVersion(lock, name) !== undefined);
  if (named && !postgres && variables.databases.size === 0) block("not-postgresql", `The settings use ${named}. Praxis's server backends use PostgreSQL only.`, "praxiflow adopt never changes a project's database.", { file: shared.find(([, text]) => text.includes(strange!))?.[0] });
  else if (!driver) block("not-postgresql", "The project lists no PostgreSQL driver. Praxis's server backends use PostgreSQL only.", "praxiflow adopt never changes a project's database.", { file: MANIFEST });
  else if (driver !== "psycopg") block("psycopg-version", "The project uses psycopg2. The code Praxis writes needs psycopg 3, and Django takes that one as soon as it is installed, so the two cannot stand side by side.", "Move to psycopg 3 first (psycopg[binary] or psycopg[c] in the place of psycopg2), as a change of its own.", { file: MANIFEST });
  const names = [...variables.names];
  const parts = names.filter(isAddressPart);
  if (parts.length && variables.databases.size === 0) block("database-parts", `The settings build the database address from parts (${parts.join(", ")}). Praxis's code and praxiflow verify read one address, from DATABASE_URL.`, "Read DATABASE_URL first, as a change of its own, and set it where the application runs.");

  // Its apps and their migrations.
  const apps = findApps(new Map([...code].filter(([file]) => !isTest(file) || isMigration(file))));
  const migrations = [...code.keys()].filter(isMigration).sort();
  const without = apps.filter(({ folder: app }) => !migrations.some((file) => file.startsWith(`${app}/migrations/`)) && [...code].some(([file, text]) => (file === `${app}/models.py` || file.startsWith(`${app}/models/`)) && hasTables(text)));
  if (without.length) block("no-migrations", `${without.map(({ name }) => name).join(", ")} ${without.length === 1 ? "has" : "have"} models and no migrations.`, `Create them first: python manage.py makemigrations ${without.map(({ label }) => label).join(" ")}. Marking them as applied on a live database (migrate --fake-initial) is your decision.`, { file: `${without[0].folder}/models.py` });
  const moved = settingsFiles.find(([, text]) => /^MIGRATION_MODULES\s*=\s*\{\s*["']/m.test(text));
  if (moved) block("migration-modules", "MIGRATION_MODULES puts the migrations of an app in another place, where adopt does not guard them.", "Keep each app's migrations in its own migrations folder first, as a change of its own.", { file: moved[0] });
  const core = apps.find(({ label }) => label === "core");
  if (core && migrations.some((file) => file.startsWith(`${core.folder}/migrations/`))) block("core-app", `The app ${core.name} is recorded as "core" in the database. Praxis has an app of that name in every Django project, for its own migrations.`, "praxiflow adopt never renames an app that has tables, so this project cannot be adopted as it is.", { file: `${core.folder}/${files.has(`${core.folder}/apps.py`) ? "apps.py" : "models.py"}` });
  const keys = [...code].find(([file, text]) => file !== "core/migrations/0001_idempotency_keys.py" && file !== "core/platform/idempotency.py" && !isTest(file) && /["']idempotency_keys["']/.test(text));
  if (keys) block("idempotency-table", "The project has an idempotency_keys table. Praxis adds one with that name for its Idempotency-Key support.", "Rename the project's table first, with a migration of your own.", { file: keys[0] });
  blockers.push(...writtenAddresses(files));

  // How it runs.
  const modules = new Modules(code.keys());
  const hosting = hostingCommands(files);
  const packages = new Set(requirements.keys());
  const wsgi = [...new Set([...writtenSettings(files, "WSGI_APPLICATION"), ...writtenSettings(files, "ASGI_APPLICATION")])].map((value) => value.replace(/\.\w+$/, "")).find((module) => modules.file(module)) ?? modulesNamed(code, /(^|\/)(wsgi|asgi)\.py$/);
  const start = startCommand(hosting, wsgi, packages);
  const entry = (start.module && modules.file(start.module)) || (wsgi && modules.file(wsgi)) || null;
  const settings = defaultSettings(entry ? code.get(entry) : undefined) ?? defaultSettings(code.get("manage.py")) ?? null;
  const exampleNames = [...files].filter(([file]) => /(^|\/)\.env\.(example|sample|template)$/.test(file)).flatMap(([, text]) => [...text.matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm)].map((match) => match[1]));
  const environment = [...new Set([...names, ...exampleNames])].sort();
  const kept = [...migrationImports(code, modules), ...(entry ? [entry] : []), ...(settings ? [modules.file(settings) ?? ""] : [])];
  const workers = hosting.map(({ line }) => /\bcelery\b.*?(?:-A|--app)[= ]([\w.]+)/.exec(line)?.[1]).flatMap((module) => (module ? [modules.file(module) ?? modules.file(`${module}.celery`) ?? ""] : []));
  const chosen = [...variables.defaults].flatMap((name) => modules.file(name) ?? modules.file(name.split(".").slice(0, -1).join(".")) ?? []);
  const legacyModules = [...new Set([...kept, ...workers, ...chosen])].filter((file) => file && !inLayers(file)).sort();

  const urlconf = writtenSettings(files, "ROOT_URLCONF")[0] ?? modulesNamed(code, /(^|\/)urls\.py$/);
  const { routes, unread } = findRoutes(code, urlconf);
  const notes: string[] = [];
  if (unread.length) notes.push(`These entries of the URLconf could not be read: ${unread.slice(0, 8).join(", ")}${unread.length > 8 ? ", …" : ""}. Add the routes they serve; stage 1 compares the list with the patterns the running project has.`);
  if (!hosting.some(({ line }) => SERVERS.test(line))) notes.push(`No file says how the application is started in production, so adopt starts it with: ${start.command}. Correct app.start if the host does something else.`);
  if (engines.size > 1 && postgres) notes.push(`The settings also name another database (${[...engines].filter((engine) => !/postg/.test(engine)).join(", ")}). adopt runs everything on PostgreSQL.`);
  if (core && !migrations.some((file) => file.startsWith(`${core.folder}/migrations/`))) notes.push(`The app ${core.name} has the label "core", which Praxis's own app has in every project. It has no tables, so stage 3 divides its code between the layers.`);
  notes.push(...committedSecrets(tree));

  const collects = settings && [...files].some(([file, text]) => (isScript(file) || file === "Procfile") && /\bcollectstatic\b/.test(text)) && settingsFiles.some(([, text]) => /^STATIC_ROOT\s*=/m.test(text));
  const packageManager = tool ?? "uv";
  return {
    blockers,
    notes,
    detected: {
      stack: "django",
      name: projectName(/^name\s*=\s*["']([^"']+)["']/m.exec(files.get(MANIFEST) ?? "")?.[1], root),
      folder: folder || null,
      packageManager,
      versions: { django, djangorestframework: version("djangorestframework"), python: /^requires-python\s*=\s*["']([^"']+)["']/m.exec(files.get(MANIFEST) ?? "")?.[1] ?? "" },
      app: {
        entry,
        build: collects ? inTool(packageManager, "python manage.py collectstatic --noinput") : null,
        start: inTool(packageManager, start.command),
        test: packages.has("pytest") ? inTool(packageManager, "pytest") : [...code.keys()].some(isTest) ? inTool(packageManager, "python manage.py test") : null,
        portVariable: "PORT",
        port: 8000,
        databaseVariables: databaseVariables(environment, [...variables.databases]),
        postgresImage: composeImage(files),
      },
      environment,
      migrations,
      deployment: await deploymentFiles(project),
      routes,
      apps,
      legacyModules,
      settings,
      accounts: accountCommands(files).map((command) => inTool(packageManager, command)),
      readme: tree.has("README.md"),
    },
  };
}

/** The only module whose file is called so, or the one nearest the root. */
function modulesNamed(code: ReadonlyMap<string, string>, pattern: RegExp): string | undefined {
  const file = [...code.keys()].filter((name) => pattern.test(name)).sort((left, right) => left.split("/").length - right.split("/").length || (left < right ? -1 : 1))[0];
  return file?.replace(/\.py$/, "").split("/").join(".");
}

/** A model that is not abstract. */
function hasTables(text: string): boolean {
  return parsePython(text).some((statement) => {
    if (!isName(statement.nodes[0], "class") || !isGroup(statement.nodes[2], "(")) return false;
    const model = statement.nodes[2].items.some((node) => node.kind === "name" && /(^|[a-z])Model$|^Abstract(Base)?User$/.test(node.value))
      || (statement.body ?? []).some((item) => /(^|\.)(\w*Field|\w*Key)$/.test(callOf(assignment(item)?.value ?? [])?.name ?? ""));
    const meta = statement.body?.find((item) => isName(item.nodes[0], "class") && isName(item.nodes[1], "Meta"));
    return model && !meta?.body?.some((item) => /^(abstract|proxy)$/.test(assignment(item)?.name ?? "") && isName(assignment(item)!.value[0], "True"));
  });
}

/** A lockfile is no source, so it is not among the files that were read. */
async function readLock(project: Project, file: string): Promise<string> {
  await readAlso(project, new RegExp(`^${file.replace(".", "\\.")}$`));
  return project.files.get(file) ?? "";
}
