import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { parseYaml } from "../lifecycle/client/yaml";
import { CONFIG_FILE } from "../lifecycle/project";
import { readTree, Tree } from "../lifecycle/tree";
import type { PackageManager } from "../config/schema";
import { parsePrismaModels } from "../generators/prisma";
import { AppRoute, findRoutes, lineAt, withoutComments } from "./routes";

/*
 * What praxiflow adopt can tell about a repository by reading it: whether it
 * is one this release can adopt, and if not, why and what to do. Nothing here
 * writes a file, runs the project's code or reads a .env file's contents.
 */

export const ADOPTION_FILE = "praxis.adoption.json";

export interface Blocker {
  /** A stable identifier, such as express-version. */
  code: string;
  file?: string;
  line?: number;
  message: string;
  fix: string;
}

/** How the application is built, started and tested today. Kept in praxis.adoption.json, where it can be corrected. */
export interface AppFacts {
  /** The file the application starts from. */
  entry: string | null;
  /** Command lines; null when the project has none. */
  build: string | null;
  start: string;
  test: string | null;
  /** The variable that sets the port, or null when the port is fixed in the code. */
  portVariable: string | null;
  port: number;
  /** The variables that hold a PostgreSQL address. adopt sets every one to its own database. */
  databaseVariables: string[];
  /** The PostgreSQL image of the throwaway database; null uses the one Praxis projects run. */
  postgresImage: string | null;
}

export interface Detected {
  name: string;
  /** The project's folder in its repository, such as server or apps/api; null at the repository's root. */
  folder: string | null;
  packageManager: PackageManager;
  versions: { express: string; prisma: string; typescript: string };
  app: AppFacts;
  /** Names of the environment variables the code and .env.example mention. Never their values. */
  environment: string[];
  migrations: string[];
  /** CI and hosting files that are there already. One outside the project's folder starts with ../, and is listed when it names the folder. */
  deployment: string[];
  routes: AppRoute[];
}

export interface Detection {
  blockers: Blocker[];
  /** Null when the stack itself is refused. */
  detected: Detected | null;
  notes: string[];
}

export interface GitState {
  branch: string | null;
  commit: string;
}

/** Read-only Git: no optional lock, so even `status` leaves .git as it was. */
export function git(root: string, ...args: string[]): { ok: boolean; output: string } {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
  });
  return { ok: result.status === 0, output: result.stdout ?? "" };
}

/** The repository `root` is in, and its folder there ("" at the repository's root). Undefined without Git. */
export function placeOf(root: string): { top: string; folder: string } | undefined {
  const top = git(root, "rev-parse", "--show-toplevel");
  if (!top.ok) return undefined;
  return { top: top.output.trim(), folder: git(root, "rev-parse", "--show-prefix").output.trim().replace(/\/$/, "") };
}

/**
 * The Git state adopt needs before it starts and before every stage:
 * committed, on a branch of its own. Only the project's folder counts: what
 * others leave uncommitted elsewhere in the repository is a note.
 */
export function checkGit(root: string): { blockers: Blocker[]; notes: string[]; state?: GitState } {
  const blockers: Blocker[] = [];
  const notes: string[] = [];
  const place = placeOf(root);
  if (!place) {
    return { notes, blockers: [{ code: "not-git", message: "The project is not in a Git repository.", fix: "Run git init, commit everything, then create a branch: git switch -c adopt-praxis." }] };
  }
  const commit = git(root, "rev-parse", "HEAD");
  if (!commit.ok) blockers.push({ code: "no-commits", message: "The repository has no commit yet.", fix: "Commit everything, then create a branch: git switch -c adopt-praxis." });
  // Git names every path from the repository's root here.
  const changed = git(root, "status", "--porcelain").output.split("\n").filter(Boolean).map((line) => line.slice(3));
  const own = `${place.folder}/`;
  // "old -> new" for a file that moved, possibly in or out of the folder; quoted when it has a space.
  const names = (file: string) => file.split(" -> ").map((name) => name.replace(/^"|"$/g, ""));
  // A folder nothing in which is committed is listed on its own, and may be one the project is in.
  const inside = (file: string) => !place.folder || names(file).some((name) => name.startsWith(own) || (name.endsWith("/") && own.startsWith(name)));
  const dirty = changed.filter(inside).map((file) => (place.folder ? names(file).map((name) => (name.startsWith(own) ? name.slice(own.length) || own : `../${name}`)).join(" -> ") : file));
  const elsewhere = changed.length - dirty.length;
  if (elsewhere > 0) notes.push(`${elsewhere === 1 ? "A file has" : `${elsewhere} files have`} uncommitted changes outside ${own}. They are not part of the adoption: commit only ${own} (git add ${own} at the repository's root).`);
  if (dirty.length > 0) {
    const shown = dirty.slice(0, 5).join(", ");
    blockers.push({ code: "dirty-tree", message: `The Git tree has uncommitted changes: ${shown}${dirty.length > 5 ? ` and ${dirty.length - 5} more` : ""}.`, fix: "Commit or stash them." });
  }
  const branch = git(root, "symbolic-ref", "--short", "-q", "HEAD");
  const name = branch.ok ? branch.output.trim() : null;
  if (commit.ok && (name === null || name === defaultBranch(root))) {
    blockers.push({ code: "default-branch", message: name === null ? "No branch is checked out." : `The current branch, ${name}, is the default branch.`, fix: "Work on a branch of its own: git switch -c adopt-praxis." });
  }
  return { blockers, notes, ...(commit.ok ? { state: { branch: name, commit: commit.output.trim() } } : {}) };
}

/** What origin says, else main or master, else the only branch there is. */
export function defaultBranch(root: string): string | undefined {
  const remote = git(root, "symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD");
  if (remote.ok) return remote.output.trim().replace(/^origin\//, "");
  const branches = git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads").output.split("\n").filter(Boolean);
  return ["main", "master"].find((name) => branches.includes(name)) ?? (branches.length === 1 ? branches[0] : undefined);
}

/* ---------------------------------------------------------------- the stack */

/** Node frameworks Praxis has no template for, by package. Some of them use Express inside, so they are looked for first. */
const OTHER_NODE: Readonly<Record<string, string>> = {
  "@nestjs/core": "NestJS",
  "@adonisjs/core": "AdonisJS",
  "@strapi/strapi": "Strapi",
  fastify: "Fastify",
  koa: "Koa",
  hono: "Hono",
  "@hapi/hapi": "hapi",
  "@apollo/server": "Apollo Server",
};

const FRONTENDS: Readonly<Record<string, string>> = {
  next: "Next.js", nuxt: "Nuxt", astro: "Astro", "@angular/core": "Angular", vue: "Vue", "react-dom": "React", svelte: "Svelte", vite: "Vite",
};

/** Data access that is not Prisma, by package. */
const OTHER_DATA: Readonly<Record<string, string>> = {
  typeorm: "TypeORM", sequelize: "Sequelize", "drizzle-orm": "Drizzle", knex: "Knex", "@mikro-orm/core": "MikroORM", kysely: "Kysely", mysql2: "MySQL", "better-sqlite3": "SQLite", pg: "node-postgres",
};

const EXPRESS_ONLY = "This release adopts Express backends only.";
const SUPPORTED = "praxiflow adopt never changes a project's framework.";

/** Languages Praxis does support, with another framework. */
const PRAXIS_USES: Readonly<Record<string, string>> = { Python: "Praxis's Python stack is Django", Go: "Praxis's Go stack is Gin" };

function refusal(name: string, supported: boolean): Detection {
  return {
    detected: null,
    notes: [],
    blockers: [supported
      ? { code: "stack-not-available", message: `This is a ${name} project. ${EXPRESS_ONLY} ${name} is not available yet.`, fix: "Praxis generates new projects on this stack today; adopting one comes in a later release." }
      : { code: "stack-unsupported", message: `This is a ${name} project, and ${PRAXIS_USES[name] ?? `Praxis has no ${name} stack`}. ${SUPPORTED}`, fix: "Praxis supports Express, Django and Gin with PostgreSQL, Convex and Supabase." }],
  };
}

type Manifest = Record<string, any>;

interface Stack {
  name: string;
  kind: "later" | "unsupported" | "frontend";
}

/** A stack read from its own files, for a folder without Express. */
function stackIn(files: ReadonlyMap<string, string>, dependencies: ReadonlySet<string>): Stack | undefined {
  const has = (file: string) => files.has(file);
  const any = (pattern: RegExp) => [...files.keys()].some((file) => pattern.test(file));
  const text = (pattern: RegExp) => [...files].filter(([file]) => pattern.test(file)).map(([, contents]) => contents.toLowerCase()).join("\n");
  const later = (name: string): Stack => ({ name, kind: "later" });
  const unsupported = (name: string): Stack => ({ name, kind: "unsupported" });
  const python = text(/^(pyproject\.toml|requirements[^/]*\.txt|Pipfile|setup\.py)$/);
  const go = files.get("go.mod") ?? "";
  if (has("manage.py") || /\bdjango\b/.test(python)) return later("Django");
  if (go) return go.includes("gin-gonic/gin") ? later("Gin") : unsupported("Go");
  if (dependencies.has("convex") || any(/^convex\/.+\.ts$/)) return later("Convex");
  if (has("supabase/config.toml")) return later("Supabase");
  if (python || any(/^[^/]+\.py$/)) return unsupported(/\bfastapi\b/.test(python) ? "FastAPI" : /\bflask\b/.test(python) ? "Flask" : "Python");
  if (has("Gemfile")) return unsupported(/\brails\b/.test(text(/^Gemfile$/)) ? "Rails" : "Ruby");
  if (has("composer.json")) return unsupported(text(/^composer\.json$/).includes("laravel/framework") ? "Laravel" : "PHP");
  if (any(/^(pom\.xml|build\.gradle(\.kts)?)$/)) return unsupported("Java or Kotlin");
  if (any(/\.(csproj|sln)$/)) return unsupported(".NET");
  if (has("Cargo.toml")) return unsupported("Rust");
  if (has("mix.exs")) return unsupported("Elixir");
  if (has("Package.swift")) return unsupported("Swift");
  if (has("pubspec.yaml")) return unsupported("Flutter or Dart");
  const frontend = Object.keys(FRONTENDS).find((name) => dependencies.has(name));
  return frontend ? { name: FRONTENDS[frontend], kind: "frontend" } : undefined;
}

function otherStack(files: ReadonlyMap<string, string>, dependencies: ReadonlySet<string>, folder: string): Detection {
  const stack = stackIn(files, dependencies);
  if (stack?.kind === "frontend") {
    return { detected: null, notes: [], blockers: [{ code: "stack-unsupported", message: `This is a ${stack.name} project with no Express backend. ${EXPRESS_ONLY}`, fix: "A frontend has no backend architecture to adopt. praxiflow feature works on it as it is." }] };
  }
  if (stack) return refusal(stack.name, stack.kind === "later");
  const folders = stacksInFolders(files);
  const found = folders.length ? ` Its folders hold ${folders.slice(0, 5).join(", ")}${folders.length > 5 ? ` and ${folders.length - 5} more` : ""}.` : "";
  return { detected: null, notes: [], blockers: [{ code: "stack-unknown", message: `There is no backend Praxis knows ${folder ? `in ${folder}/` : "at the root of this repository"}.${found} ${EXPRESS_ONLY}`, fix: "Praxis adopts one Express application at a time: at the repository's root, or in a folder of it given with --project." }] };
}

/** "server (FastAPI)" for each folder, at most three deep, that has a project of its own. */
function stacksInFolders(files: ReadonlyMap<string, string>): string[] {
  const folders = new Set([...files.keys()].map((file) => /^((?:[^/]+\/){1,3})(?:package\.json|pyproject\.toml|requirements\.txt|go\.mod|manage\.py|Gemfile|Cargo\.toml|Package\.swift|pubspec\.yaml)$/.exec(file)?.[1]).filter((folder): folder is string => folder !== undefined));
  return [...folders].sort().flatMap((folder) => {
    const inside = new Map([...files].filter(([file]) => file.startsWith(folder)).map(([file, contents]) => [file.slice(folder.length), contents] as const));
    const stack = stackIn(inside, packagesIn(inside.get("package.json")));
    return stack ? [`${folder.slice(0, -1)} (${stack.name})`] : [];
  });
}

function packagesIn(manifest: string | undefined): ReadonlySet<string> {
  try {
    const parsed = JSON.parse(manifest ?? "{}") as Manifest;
    return new Set(Object.keys({ ...parsed.devDependencies, ...parsed.dependencies }));
  } catch {
    return new Set();
  }
}

/** Text files worth reading. A .env file is listed but never read. */
const READ = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|prisma|sql|txt|py|rb|mod|csproj|sln|xml|gradle|kts|exs)$|(?:^|\/)(?:Dockerfile|Gemfile|Pipfile|Procfile|\.env\.(?:example|sample|template))$/;
const LOCKFILES: ReadonlyArray<[string, PackageManager]> = [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lock", "bun"], ["bun.lockb", "bun"], ["package-lock.json", "npm"]];

/** Files that hold environment values: .env, .env.local, prod.env, .envrc. Their contents are never read or copied. */
export function isEnvironmentFile(file: string): boolean {
  const name = path.posix.basename(file);
  return /^\.envrc$|(^|\.)env(\.[^/]+)?$/.test(name) && !/\.(example|sample|template|[cm]?[jt]s|d\.ts)$/.test(name);
}

/** Whether the project in `folder` ("" or "web/") is an Express application, by its packages and, beside a frontend, its code. */
const usesExpress = (files: ReadonlyMap<string, string>, folder: string, dependencies: ReadonlySet<string>) =>
  dependencies.has("express") && (!Object.keys(FRONTENDS).some((name) => dependencies.has(name)) || [...files].some(([file, contents]) => file.startsWith(folder) && /\.[cm]?[jt]sx?$/.test(file) && /(?:from\s+|import\s+|import\(\s*|require\(\s*)["']express["']/.test(contents)));

const isRead = (file: string) => READ.test(file) && !isEnvironmentFile(file);

/**
 * The files Git tracks or would add. Every ignore rule counts, also those in
 * .git/info/exclude, so worktrees and build output are not taken for the project.
 */
async function readProject(root: string): Promise<Tree> {
  const listed = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  if (!listed.ok) return readTree(root, { gitignore: true, readContents: isRead });
  const tree: Tree = new Map();
  for (const file of [...new Set(listed.output.split("\0"))].filter(Boolean).sort()) {
    if (/(^|\/)node_modules\//.test(file)) continue;
    const absolute = path.join(root, file);
    const stats = await lstat(absolute).catch(() => undefined);
    if (!stats?.isFile()) continue;
    tree.set(file, { contents: isRead(file) ? await readFile(absolute) : Buffer.alloc(0), executable: (stats.mode & 0o111) !== 0 });
  }
  return tree;
}

export async function detect(root: string): Promise<Detection> {
  const place = placeOf(root) ?? { top: root, folder: "" };
  const { folder } = place;
  const tree = await readProject(root);
  const files = new Map<string, string>();
  for (const [file, { contents }] of tree) files.set(file, contents.toString("utf8"));

  let manifest: Manifest = {};
  if (files.has("package.json")) {
    try {
      manifest = JSON.parse(files.get("package.json")!) as Manifest;
    } catch (error) {
      return { detected: null, notes: [], blockers: [{ code: "package-json", file: "package.json", message: `package.json is not valid JSON: ${(error as Error).message}`, fix: "Correct it." }] };
    }
  }
  const ranges: Record<string, string> = { ...manifest.devDependencies, ...manifest.dependencies };
  const dependencies = new Set(Object.keys(ranges));
  // Starters list packages they never use: beside a frontend, Express counts only when some code imports it.
  if (dependencies.has("express") && !usesExpress(files, "", dependencies)) dependencies.delete("express");
  const other = Object.keys(OTHER_NODE).find((name) => dependencies.has(name));
  if (other) return refusal(OTHER_NODE[other], false);
  const others = [...files.keys()].filter((file) => /(^|\/)package\.json$/.test(file) && file !== "package.json");
  if (!dependencies.has("express")) {
    const nested = others.filter((file) => usesExpress(files, file.slice(0, -"package.json".length), packagesIn(files.get(file))));
    return nested.length ? { detected: null, notes: [], blockers: [several(folder, others, nested, files)] } : otherStack(files, dependencies, folder);
  }

  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });
  if (others.length || manifest.workspaces || files.has("pnpm-workspace.yaml")) blockers.push(several(folder, others));
  if (folder) blockers.push(...folderBlockers(place, files, manifest));
  const frontend = Object.keys(FRONTENDS).find((name) => dependencies.has(name) && name !== "vite");
  if (frontend) block("frontend-present", `package.json lists ${FRONTENDS[frontend]} beside Express. This release adopts a backend on its own; a backend with a frontend is not available yet.`, "Wait for full-stack adoption, or move the frontend to its own repository first.", { file: "package.json" });

  // The language.
  const code = [...files].filter(([file]) => /\.[cm]?[jt]s$/.test(file) && !/\.d\.[cm]?ts$/.test(file));
  const application = code.filter(([file]) => !/(^|\/)(tests?|__tests__|scripts?|migrations)\/|\.(test|spec|config)\.|^[^/]+\.[cm]?js$/.test(file));
  const javascript = application.filter(([file]) => /\.[cm]?js$/.test(file)).map(([file]) => file);
  if (!dependencies.has("typescript") || !files.has("tsconfig.json") || (javascript.length > 0 && javascript.length === application.length)) {
    block("not-typescript", "This is an Express project in JavaScript. Praxis's Express backends are TypeScript only.", "Move the code to TypeScript first, as a change of its own, then run adopt again.");
  } else if (javascript.length > 0) {
    block("not-typescript", `Part of the application is JavaScript: ${javascript.slice(0, 5).join(", ")}${javascript.length > 5 ? ` and ${javascript.length - 5} more` : ""}.`, "Rename these files to .ts and give them types first.", { file: javascript[0] });
  }
  if (manifest.type !== "module") block("not-esm", "The project uses CommonJS: package.json has no \"type\": \"module\". The code Praxis writes uses ES modules.", "Move to ES modules first, as a change of its own.", { file: "package.json" });

  // Versions. An upgrade across a major version changes behaviour, so it comes first and alone.
  const major = (name: string, wanted: number, label: string) => {
    const version = versionOf(root, name, ranges[name], files.get("package-lock.json"));
    if (version === undefined) block(`${label.toLowerCase()}-version`, `The version of ${name} cannot be read from package.json (${ranges[name]}).`, `Name a version, such as "^${wanted}.0.0".`, { file: "package.json" });
    else if (Number.parseInt(version, 10) > wanted) block(`${label.toLowerCase()}-version`, `The project uses ${label} ${Number.parseInt(version, 10)}, which is newer than the ${label} ${wanted} this version of Praxis writes code for.`, "Wait for a Praxis release that supports it.", { file: "package.json" });
    else if (Number.parseInt(version, 10) !== wanted) block(`${label.toLowerCase()}-version`, `The project uses ${label} ${Number.parseInt(version, 10)}. Adoption needs ${label} ${wanted}.`, `Upgrade ${label} to ${wanted} first, as a change of its own, and release it. Then run adopt again.`, { file: "package.json" });
    return version ?? ranges[name];
  };
  const express = major("express", 5, "Express");

  // The database.
  const data = Object.keys(OTHER_DATA).find((name) => dependencies.has(name));
  const prismaPackage = ["prisma", "@prisma/client"].find((name) => dependencies.has(name));
  let prisma = "";
  const migrations = [...new Set([...files.keys()].map((file) => /^prisma\/migrations\/([^/]+)\/migration\.sql$/.exec(file)?.[1]).filter((name): name is string => name !== undefined))].sort();
  const schema = files.get("prisma/schema.prisma");
  if (["mongoose", "mongodb", "typegoose"].some((name) => dependencies.has(name)) || /provider\s*=\s*"mongodb"/.test(schema ?? "")) {
    block("mongodb", "The project uses MongoDB. Praxis's server backends use PostgreSQL only.", "praxiflow adopt never changes a project's database, so this project cannot be adopted.");
  } else if (!prismaPackage) {
    block("no-prisma", `The project does not use Prisma${data ? `; it uses ${OTHER_DATA[data]}` : ""}. Praxis's Express backends keep their data in PostgreSQL through Prisma.`, "praxiflow adopt never changes a project's data access, so this project cannot be adopted as it is.", { file: "package.json" });
  } else {
    prisma = major(prismaPackage, 7, "Prisma");
    if (schema === undefined) block("prisma-layout", "There is no prisma/schema.prisma. The Praxis commands read and extend that file.", "Move the schema to prisma/schema.prisma (one file) and the migrations to prisma/migrations, as a change of its own.");
    else {
      const provider = /datasource\s+\w+\s*\{[^}]*provider\s*=\s*"([^"]+)"/.exec(schema)?.[1];
      if (provider !== "postgresql" && provider !== "postgres") block("not-postgresql", `prisma/schema.prisma uses ${provider ?? "no datasource provider"}. Praxis's server backends use PostgreSQL only.`, "praxiflow adopt never changes a project's database.", { file: "prisma/schema.prisma" });
      if (parsePrismaModels(schema).some((model) => model.table === "idempotency_keys" || model.name === "IdempotencyKey")) block("idempotency-table", "The schema already has an idempotency_keys table. Praxis adds one with that name for its Idempotency-Key support.", "Rename the project's table and model first, with a migration of your own.", { file: "prisma/schema.prisma" });
    }
    if (migrations.length === 0) block("no-migrations", "There is no migration history in prisma/migrations (a database kept in step with prisma db push has none).", "Create a baseline first (Prisma's documentation: Baselining a database). Marking it as applied on a live database is your decision.");
    else {
      const last = migrations[migrations.length - 1];
      if (!/^\d{14}_/.test(last)) block("migration-names", `The last migration, ${last}, has no timestamp in its name, so a new one would not sort after it.`, "Add a new migration with Prisma first, so the last one has a timestamp. Never rename one that was applied.", { file: `prisma/migrations/${last}/migration.sql` });
    }
  }
  blockers.push(...writtenAddresses(files));

  // How it runs.
  const lock = LOCKFILES.find(([file]) => tree.has(file));
  if (!lock) block("no-lockfile", "There is no lockfile, so two installs can differ.", "Install the dependencies and commit the lockfile.");
  const packageManager = lock?.[1] ?? "npm";
  const scripts = (manifest.scripts ?? {}) as Record<string, string>;
  const script = (name: string) => (scripts[name] ? `${packageManager} run ${name}` : null);
  if (!scripts.start) block("no-start-script", "package.json has no start script, so adopt cannot run the application to record what it does.", "Add the command that starts it in production as \"start\".", { file: "package.json" });
  const runtime = code.filter(([file]) => !/(^|\/)(tests?|__tests__)\/|\.(test|spec)\./.test(file));
  const names = environmentNames(runtime, files);
  const separate = names.filter((name) => /^(DB|DATABASE|POSTGRES|PG)_?HOST(NAME)?$/.test(name) && runtime.some(([, contents]) => withoutComments(contents).includes(name)));
  if (separate.length) block("database-parts", `The application builds its database address from parts (${separate.join(", ")}). Praxis's code and praxiflow verify read one address, from DATABASE_URL.`, "Read DATABASE_URL first, as a change of its own, and set it where the application runs.");
  const text = runtime.map(([, contents]) => withoutComments(contents)).join("\n");
  const listen = /\.listen\(\s*(\d{2,5})\b/.exec(text)?.[1] ?? /\bPORT\b[^\n]{0,20}?(?:\?\?|\|\|)\s*["']?(\d{2,5})/.exec(text)?.[1];
  const databaseNames = [...text.matchAll(/(?:connectionString|url)\s*:\s*(?:env\(\s*["'](\w+)|process\.env\.(\w+))/g), ...(schema ?? "").matchAll(/(?:url|directUrl|shadowDatabaseUrl)\s*=\s*env\(\s*"(\w+)"/g)]
    .map((match) => match[1] ?? match[2]);
  const { routes, unmounted } = findRoutes(new Map(runtime));
  const compose = [...files.keys()].filter((file) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(file));
  const image = compose.map((file) => /image:\s*["']?(\S*(?:postgres|postgis|pgvector|timescale)\S*?)["']?\s*$/m.exec(files.get(file)!)?.[1]).find((value) => value && !value.includes("$"));

  const notes: string[] = [];
  if (unmounted.length) notes.push(`Nothing was seen to mount the router of these routes, so they are not in the list: ${unmounted.slice(0, 8).map((route) => `${route.method} ${route.path} (${route.source})`).join(", ")}${unmounted.length > 8 ? ", …" : ""}. Add the ones the application serves.`);
  const secrets = [...tree.keys()].filter(isEnvironmentFile);
  if (secrets.length) notes.push(`Committed to Git: ${secrets.join(", ")}. adopt does not read such a file, but anyone with the repository can: remove it and change the values that matter.`);
  if (data && prismaPackage && !["pg"].includes(data)) notes.push(`The project also uses ${OTHER_DATA[data]}. Praxis's rules allow database access only in a module's repository.ts, through Prisma.`);

  return {
    blockers,
    detected: {
      name: projectName(manifest.name, root),
      folder: folder || null,
      packageManager,
      versions: { express, prisma, typescript: ranges.typescript ?? "" },
      app: {
        entry: entryPoint(scripts.start, manifest.main, new Set(files.keys())),
        build: script("build"),
        start: scripts.start ? `${packageManager} run start` : "",
        test: scripts.test && !/no test specified/.test(scripts.test) ? script("test") : null,
        portVariable: /\bprocess\.env(?:\.PORT\b|\[["']PORT["']\])|\bPORT\b\s*:/.test(text) ? "PORT" : null,
        port: Number(listen ?? 3000),
        databaseVariables: [...new Set(["DATABASE_URL", ...databaseNames, ...names.filter((name) => /^(?:DATABASE|DB|POSTGRES|POSTGRESQL|PG|DIRECT|SHADOW)(?:_\w+)?_(?:URL|URI|DSN)$/.test(name))])].sort(),
        postgresImage: image ?? null,
      },
      environment: names,
      migrations,
      deployment: [...files.keys()].filter((file) => /^(\.github\/workflows\/.+|\.gitlab-ci\.yml|\.circleci\/.+|azure-pipelines\.yml|Dockerfile|Procfile|fly\.toml|render\.yaml|railway\.(json|toml)|app\.yaml|vercel\.json|(docker-)?compose(\.[\w-]+)?\.ya?ml)$/.test(file)).sort().concat(folder ? await namedOutside(place) : []),
      routes,
    },
    notes,
  };
}

/** `express` are the package.json files of the Express applications in folders, when the one looked at is none. */
function several(folder: string, others: readonly string[], express: readonly string[] = [], files: ReadonlyMap<string, string> = new Map()): Blocker {
  const folders = express.map((file) => path.posix.dirname(file));
  const adopted = folders.filter((item) => files.has(`${item}/${CONFIG_FILE}`));
  const open = folders.filter((item) => !adopted.includes(item));
  const command = (item: string) => `praxiflow adopt --check --project ${item}`;
  if (folders.length > 0) {
    const where = `${folders.length === 1 ? "The Express application is" : "There are Express applications"} in ${folders.join(", ")}.`;
    if (open.length === 0) return { code: "already-praxis", file: `${adopted[0]}/${CONFIG_FILE}`, message: `${where} ${adopted.length === 1 ? "It is" : "They are"} a Praxis project already.`, fix: `Use praxiflow status --project ${adopted[0]}.` };
    return {
      code: "several-applications",
      message: `${where} Praxis adopts one application, in the folder it is in; the other folders stay as they are.`,
      fix: `Give its folder: ${open.map(command).join(", or ")}.`,
    };
  }
  return {
    code: "several-applications",
    message: `${folder ? `${folder}/` : "The repository"} holds more than one package${others.length ? `: ${others.slice(0, 5).join(", ")}` : " (it is a workspace)"}. Praxis adopts one application, in a folder that holds nothing else.`,
    fix: `Move the backend into a folder of its own first, with git mv, as a change of its own. Then adopt that folder: ${command("<folder>")}.`,
  };
}

/* ------------------------------------- a project in a folder of a repository */

const readText = (file: string): string | undefined => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

/** What only a folder of a larger repository can have wrong: it must build alone, with a lockfile of its own. */
function folderBlockers({ top, folder }: { top: string; folder: string }, files: ReadonlyMap<string, string>, manifest: Manifest): Blocker[] {
  const blockers: Blocker[] = [];
  const parts = folder.split("/");
  for (let depth = parts.length - 1; depth >= 0; depth -= 1) {
    const above = parts.slice(0, depth).join("/");
    const inner = parts.slice(depth).join("/");
    const at = (file: string) => path.posix.join(above, file);
    if (readText(path.join(top, above, CONFIG_FILE)) !== undefined) {
      blockers.push({ code: "already-praxis", message: `${folder}/ is part of the Praxis project ${above ? `in ${above}/` : "at the repository's root"} (${at(CONFIG_FILE)}).`, fix: "Use praxiflow status there." });
    }
    const listing = workspaceThatLists(path.join(top, above), inner);
    if (listing) {
      blockers.push({
        code: "workspace",
        message: `${folder}/ is a member of the workspace in ${at(listing)}, so its lockfile and node_modules are ${above ? `in ${above}/` : "at the repository's root"}. Its Docker image, its installs in CI and praxiflow verify need them in the folder.`,
        fix: `Take it out of the workspace first, as a change of its own: remove it from ${at(listing)}, install in ${folder}/ and at the workspace's root, and commit both lockfiles.`,
      });
    }
  }
  const outside = reachesOutside(files, manifest);
  if (outside.length > 0) {
    const [first] = outside;
    blockers.push({
      code: "outside-code",
      file: first.file,
      line: first.line,
      message: `${folder}/ uses files outside itself: ${outside.slice(0, 5).map((item) => `${item.target} (${item.file}:${item.line})`).join(", ")}${outside.length > 5 ? ` and ${outside.length - 5} more` : ""}. The folder must build on its own: in its Docker image, and in the copy adopt checks.`,
      fix: "Copy what it needs into the folder, or publish it as a package, as a change of its own.",
    });
  }
  return blockers;
}

/** The file in `directory` that makes `folder` a member of a JavaScript workspace. */
function workspaceThatLists(directory: string, folder: string): string | undefined {
  const lists = (patterns: unknown): boolean => {
    let member = false;
    for (const pattern of Array.isArray(patterns) ? patterns.map(String) : []) {
      const body = pattern.replace(/^!/, "").replace(/^\.\//, "").replace(/\/$/, "");
      const expression = body.split(/(\*\*\/?|\*)/).map((part) => (part === "**/" ? "(?:.*/)?" : part === "**" ? ".*" : part === "*" ? "[^/]*" : part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))).join("");
      if (new RegExp(`^${expression}$`).test(folder)) member = !pattern.startsWith("!");
    }
    return member;
  };
  try {
    const { workspaces } = JSON.parse(readText(path.join(directory, "package.json")) ?? "{}") as Manifest;
    if (lists(Array.isArray(workspaces) ? workspaces : workspaces?.packages)) return "package.json";
  } catch {
    // Not a manifest any package manager reads.
  }
  try {
    const parsed = parseYaml(readText(path.join(directory, "pnpm-workspace.yaml")) ?? "{}") as Manifest | null;
    if (lists(parsed?.packages)) return "pnpm-workspace.yaml";
  } catch {
    // As above.
  }
  return undefined;
}

/** Imports, TypeScript settings and packages that name a path above the project's folder. */
function reachesOutside(files: ReadonlyMap<string, string>, manifest: Manifest): Array<{ file: string; line: number; target: string }> {
  const found: Array<{ file: string; line: number; target: string }> = [];
  const look = (file: string, text: string, pattern: RegExp) => {
    for (const match of text.matchAll(pattern)) {
      if (path.posix.join(path.posix.dirname(file), match[1]).startsWith("../")) found.push({ file, line: lineAt(text, match.index ?? 0), target: match[1] });
    }
  };
  for (const [file, contents] of files) {
    if (/\.[cm]?[jt]sx?$/.test(file)) look(file, withoutComments(contents), /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|\brequire\(\s*)["'](\.\.?\/[^"'\n]*)["']/g);
    else if (/(^|\/)tsconfig[^/]*\.json$/.test(file)) look(file, withoutComments(contents), /"(\.\.\/[^"\n]*)"/g);
  }
  for (const [name, version] of Object.entries({ ...manifest.devDependencies, ...manifest.dependencies } as Record<string, string>)) {
    if (/^workspace:/.test(version) || path.posix.normalize(/^(?:file|link|portal):(.*)$/.exec(version)?.[1] ?? ".").startsWith("..")) {
      found.push({ file: "package.json", line: lineAt(files.get("package.json")!, files.get("package.json")!.indexOf(`"${name}"`)), target: `${name} ${version}` });
    }
  }
  return found;
}

/** Files elsewhere in the repository that may build, start or deploy the project: they name its folder. */
async function namedOutside({ top, folder }: { top: string; folder: string }): Promise<string[]> {
  const kinds = /(^|\/)(\.github\/(workflows\/.+|dependabot\.ya?ml)|\.gitlab-ci\.yml|\.circleci\/.+|azure-pipelines\.yml|[^/]*Dockerfile[^/]*|Procfile|Makefile|[Jj]ustfile|Taskfile\.ya?ml|fly\.toml|render\.yaml|railway\.(json|toml)|app\.yaml|vercel\.json|(docker-)?compose(\.[\w-]+)?\.ya?ml|package\.json)$/;
  const named = new RegExp(`(^|[\\s"'=:,(\\[/])${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(/|["'\\s:,)\\]]|$)`, "m");
  return git(top, "ls-files", "-z").output.split("\0")
    .filter((file) => file && !file.startsWith(`${folder}/`) && !/(^|\/)node_modules\//.test(file) && kinds.test(file) && named.test(readText(path.join(top, file)) ?? ""))
    .map((file) => path.posix.relative(folder, file))
    .sort();
}

/** Other Praxis projects of the repository that have this name. */
export function sameName(root: string, name: string): string[] {
  const place = placeOf(root);
  if (!place?.folder) return [];
  return git(place.top, "ls-files", "-z").output.split("\0").filter((file) => path.posix.basename(file) === CONFIG_FILE).filter((file) => {
    try {
      return (JSON.parse(readText(path.join(place.top, file)) ?? "{}") as Manifest).name === name;
    } catch {
      return false;
    }
  }).map((file) => path.posix.dirname(file));
}

/** A version's number: from the range in package.json, else from npm's lockfile or the installed package. */
function versionOf(root: string, name: string, range: string, lock: string | undefined): string | undefined {
  const written = /^[\^~>=v\s]*(\d+)(?:\.|$|\s)/.exec(range);
  if (written) return range.replace(/^[^\d]*/, "").split(/\s/)[0];
  try {
    const locked = lock && (JSON.parse(lock) as Manifest).packages?.[`node_modules/${name}`]?.version;
    if (typeof locked === "string") return locked;
    return (JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")) as Manifest).version;
  } catch {
    return undefined;
  }
}

function projectName(name: unknown, root: string): string {
  const base = (typeof name === "string" && name ? name : path.basename(root)).replace(/^@[^/]+\//, "");
  return base.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 40) || "api";
}

/** The source file of `node dist/index.js`, `tsx src/server.ts` and the like. */
function entryPoint(start: string | undefined, main: unknown, files: ReadonlySet<string>): string | null {
  // node --import ./dist/instrument.js dist/index.js starts index.js; the first file is only loaded before it.
  const command = (start ?? "").replace(/(^|\s)(?:--(?:import|require|loader|experimental-loader|env-file|env-file-if-exists|tsconfig|project|config)|-r|-c)(?:=|\s+)\S+/g, "$1");
  const named = [...command.matchAll(/(?:^|\s)((?:\.\/)?[\w./-]+\.[cm]?[jt]s)\b/g)].map((match) => match[1].replace(/^\.\//, ""));
  if (typeof main === "string") named.push(main.replace(/^\.\//, ""));
  for (const file of named) {
    const source = file.replace(/\.([cm]?)js$/, ".$1ts");
    const inside = source.replace(/^(?:dist|build|out|lib)\//, "");
    const found = [file, source, `src/${inside}`, inside].find((candidate) => files.has(candidate));
    if (found) return found;
  }
  return ["src/index.ts", "src/server.ts", "src/main.ts", "src/app.ts", "index.ts", "server.ts"].find((file) => files.has(file)) ?? null;
}

function environmentNames(code: ReadonlyArray<[string, string]>, files: ReadonlyMap<string, string>): string[] {
  const names = new Set<string>();
  for (const [, contents] of code) {
    const source = withoutComments(contents);
    for (const match of source.matchAll(/process\.env(?:\.([A-Za-z_]\w*)|\[\s*["']([A-Za-z_]\w*)["']\s*\])/g)) names.add(match[1] ?? match[2]);
    for (const match of source.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) for (const part of match[1].split(",")) if (/^\s*[A-Za-z_]\w*/.test(part)) names.add(/[A-Za-z_]\w*/.exec(part)![0]);
  }
  for (const [file, contents] of files) {
    if (/(^|\/)\.env\.(example|sample|template)$/.test(file)) for (const match of contents.matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm)) names.add(match[1]);
  }
  return [...names].sort();
}

/**
 * A PostgreSQL address with a real host, written in a file the application may
 * read: adopt could not keep the application away from it. The value is not
 * repeated, because it may hold a password.
 */
function writtenAddresses(files: ReadonlyMap<string, string>): Blocker[] {
  const blockers: Blocker[] = [];
  for (const [file, contents] of files) {
    if (/\.(txt|sql)$|(^|\/)\.env\./.test(file)) continue;
    for (const match of contents.matchAll(/\b(?:postgres(?:ql)?|prisma(?:\+postgres)?):\/\/(?:[^\s"'`@/]*@)?([A-Za-z0-9.-]+)/g)) {
      // A name without a dot is a Compose service or localhost.
      if (!match[1].includes(".") || /^127\.|(^|\.)example\.(com|org|net)$|\.(local|internal|test)$/.test(match[1])) continue;
      blockers.push({ code: "database-address", file, line: lineAt(contents, match.index ?? 0), message: "A database address with a real host is written in this file, so adopt cannot be sure the application stays away from it.", fix: "Read it from an environment variable instead, and change its password: it is in the Git history." });
      break;
    }
  }
  return blockers;
}
