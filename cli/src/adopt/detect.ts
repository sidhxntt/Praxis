import { spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { CONFIG_FILE } from "../lifecycle/project";
import { readTree } from "../lifecycle/tree";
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
  packageManager: PackageManager;
  versions: { express: string; prisma: string; typescript: string };
  app: AppFacts;
  /** Names of the environment variables the code and .env.example mention. Never their values. */
  environment: string[];
  migrations: string[];
  /** CI and hosting files that are there already. */
  deployment: string[];
  routes: AppRoute[];
  notes: string[];
}

export interface Detection {
  blockers: Blocker[];
  /** Null when the stack itself is refused. */
  detected: Detected | null;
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

/** The Git state adopt needs before it starts and before every stage: committed, on a branch of its own. */
export function checkGit(root: string): { blockers: Blocker[]; state?: GitState } {
  const blockers: Blocker[] = [];
  const top = git(root, "rev-parse", "--show-toplevel");
  if (!top.ok) {
    return { blockers: [{ code: "not-git", message: "The project is not in a Git repository.", fix: "Run git init, commit everything, then create a branch: git switch -c adopt-praxis. Git is how you undo an adoption." }] };
  }
  if (realpathSync(top.output.trim()) !== realpathSync(root)) {
    blockers.push({ code: "several-applications", message: `The project is a folder inside the repository ${top.output.trim()}. This release adopts a repository that holds one application at its root.`, fix: "Give the repository's root folder with --project, or move the application to a repository of its own first." });
  }
  const commit = git(root, "rev-parse", "HEAD");
  if (!commit.ok) blockers.push({ code: "no-commits", message: "The repository has no commit yet.", fix: "Commit everything, then create a branch: git switch -c adopt-praxis." });
  const dirty = git(root, "status", "--porcelain").output.split("\n").filter(Boolean).map((line) => line.slice(3));
  if (dirty.length > 0) {
    const shown = dirty.slice(0, 5).join(", ");
    blockers.push({ code: "dirty-tree", message: `The Git tree has uncommitted changes: ${shown}${dirty.length > 5 ? ` and ${dirty.length - 5} more` : ""}.`, fix: "Commit or stash them, so every stage starts from a commit you can go back to." });
  }
  const branch = git(root, "symbolic-ref", "--short", "-q", "HEAD");
  const name = branch.ok ? branch.output.trim() : null;
  if (commit.ok && (name === null || name === defaultBranch(root))) {
    blockers.push({ code: "default-branch", message: name === null ? "No branch is checked out." : `The current branch, ${name}, is the default branch.`, fix: "Work on a branch of its own: git switch -c adopt-praxis. Deleting it undoes the adoption." });
  }
  return { blockers, ...(commit.ok ? { state: { branch: name, commit: commit.output.trim() } } : {}) };
}

/** What origin says, else main or master, else the only branch there is. */
function defaultBranch(root: string): string | undefined {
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
  "@feathersjs/feathers": "Feathers",
  "@loopback/core": "LoopBack",
  "@strapi/strapi": "Strapi",
  payload: "Payload",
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

function refusal(name: string, supported: boolean): Detection {
  return {
    detected: null,
    blockers: [supported
      ? { code: "stack-not-available", message: `This is a ${name} project. ${EXPRESS_ONLY} ${name} is not available yet.`, fix: "Nothing to do in the project. Praxis generates new projects on this stack today; adopting an existing one comes in a later release." }
      : { code: "stack-unsupported", message: `This is a ${name} project, and Praxis has no ${name} stack. ${SUPPORTED}`, fix: "Praxis supports Express, Django and Gin with PostgreSQL, Convex and Supabase. praxiflow feature still gives any project its SEO files and design skills." }],
  };
}

type Manifest = Record<string, any>;

/** A stack read from its own files, for a repository without Express. */
function otherStack(files: ReadonlyMap<string, string>, dependencies: ReadonlySet<string>): Detection {
  const has = (file: string) => files.has(file);
  const any = (pattern: RegExp) => [...files.keys()].some((file) => pattern.test(file));
  const text = (pattern: RegExp) => [...files].filter(([file]) => pattern.test(file)).map(([, contents]) => contents.toLowerCase()).join("\n");
  const python = text(/^(pyproject\.toml|requirements[^/]*\.txt|Pipfile|setup\.py)$/);
  const go = files.get("go.mod") ?? "";
  if (has("manage.py") || /\bdjango\b/.test(python)) return refusal("Django", true);
  if (go) return go.includes("gin-gonic/gin") ? refusal("Gin", true) : refusal("Go (without Gin)", false);
  if (dependencies.has("convex") || any(/^convex\/.+\.ts$/)) return refusal("Convex", true);
  if (has("supabase/config.toml")) return refusal("Supabase", true);
  if (python || any(/^[^/]+\.py$/)) return refusal(/\bfastapi\b/.test(python) ? "FastAPI" : /\bflask\b/.test(python) ? "Flask" : "Python (without Django)", false);
  if (has("Gemfile")) return refusal(/\brails\b/.test(text(/^Gemfile$/)) ? "Rails" : "Ruby", false);
  if (has("composer.json")) return refusal(text(/^composer\.json$/).includes("laravel/framework") ? "Laravel" : "PHP", false);
  if (any(/^(pom\.xml|build\.gradle(\.kts)?)$/)) return refusal("Java or Kotlin", false);
  if (any(/\.(csproj|sln)$/)) return refusal(".NET", false);
  if (has("Cargo.toml")) return refusal("Rust", false);
  if (has("mix.exs")) return refusal("Elixir", false);
  const frontend = Object.keys(FRONTENDS).find((name) => dependencies.has(name));
  if (frontend) {
    return { detected: null, blockers: [{ code: "stack-unsupported", message: `This is a ${FRONTENDS[frontend]} project with no Express backend. ${EXPRESS_ONLY}`, fix: "A frontend has no backend architecture to adopt. praxiflow feature seo and praxiflow feature design work on it as it is." }] };
  }
  return { detected: null, blockers: [{ code: "stack-unknown", message: `No backend Praxis knows was found: package.json does not list express, and there is no Django, Gin, Convex or Supabase project here. ${EXPRESS_ONLY}`, fix: "Give the backend's folder with --project." }] };
}

/** Text files worth reading. A .env file is listed but never read. */
const READ = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|prisma|sql|txt|py|rb|mod|csproj|sln|xml|gradle|kts|exs)$|(?:^|\/)(?:Dockerfile|Gemfile|Pipfile|Procfile|\.env\.(?:example|sample|template))$/;
const LOCKFILES: ReadonlyArray<[string, PackageManager]> = [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lock", "bun"], ["bun.lockb", "bun"], ["package-lock.json", "npm"]];

/** Files that hold environment values: .env, .env.local, prod.env, .envrc. Their contents are never read or copied. */
export function isEnvironmentFile(file: string): boolean {
  const name = path.posix.basename(file);
  return /^\.envrc$|(^|\.)env(\.[^/]+)?$/.test(name) && !/\.(example|sample|template|[cm]?[jt]s|d\.ts)$/.test(name);
}

export async function detect(root: string): Promise<Detection> {
  const tree = await readTree(root, { gitignore: true, readContents: (file) => READ.test(file) && !isEnvironmentFile(file) });
  const files = new Map<string, string>();
  for (const [file, { contents }] of tree) files.set(file, contents.toString("utf8"));

  let manifest: Manifest = {};
  if (files.has("package.json")) {
    try {
      manifest = JSON.parse(files.get("package.json")!) as Manifest;
    } catch (error) {
      return { detected: null, blockers: [{ code: "package-json", file: "package.json", message: `package.json is not valid JSON: ${(error as Error).message}`, fix: "Correct it." }] };
    }
  }
  const ranges: Record<string, string> = { ...manifest.devDependencies, ...manifest.dependencies };
  const dependencies = new Set(Object.keys(ranges));
  const other = Object.keys(OTHER_NODE).find((name) => dependencies.has(name));
  if (other) return refusal(OTHER_NODE[other], false);
  const others = [...files.keys()].filter((file) => /(^|\/)package\.json$/.test(file) && file !== "package.json");
  if (!dependencies.has("express")) {
    const nested = others.filter((file) => /"express"\s*:/.test(files.get(file)!));
    return nested.length ? { detected: null, blockers: [several(others)] } : otherStack(files, dependencies);
  }

  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });
  if (others.length || manifest.workspaces || files.has("pnpm-workspace.yaml")) blockers.push(several(others));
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
    if (migrations.length === 0) block("no-migrations", "There is no migration history in prisma/migrations (a database kept in step with prisma db push has none).", "Create a baseline first: https://www.prisma.io/docs/orm/prisma-migrate/workflows/baselining. Marking it as applied on a live database is your decision; adopt never touches one.");
    else {
      const last = migrations[migrations.length - 1];
      if (!/^\d{14}_/.test(last)) block("migration-names", `The last migration, ${last}, has no timestamp in its name, so a new one would not sort after it.`, "Praxis cannot add a migration to this history. Never rename one that was applied: add a new migration with prisma migrate dev first, so the last one has a timestamp.", { file: `prisma/migrations/${last}/migration.sql` });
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
  const text = runtime.map(([, contents]) => withoutComments(contents)).join("\n");
  const listen = /\.listen\(\s*(\d{2,5})\b/.exec(text)?.[1] ?? /\bPORT\b[^\n]{0,20}?(?:\?\?|\|\|)\s*["']?(\d{2,5})/.exec(text)?.[1];
  const databaseNames = [...text.matchAll(/(?:connectionString|url)\s*:\s*(?:env\(\s*["'](\w+)|process\.env\.(\w+))/g), ...(schema ?? "").matchAll(/(?:url|directUrl|shadowDatabaseUrl)\s*=\s*env\(\s*"(\w+)"/g)]
    .map((match) => match[1] ?? match[2]);
  const { routes, unmounted } = findRoutes(new Map(runtime));
  const compose = [...files.keys()].filter((file) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(file));
  const image = compose.map((file) => /image:\s*["']?(\S*(?:postgres|postgis|pgvector|timescale)\S*?)["']?\s*$/m.exec(files.get(file)!)?.[1]).find((value) => value && !value.includes("$"));

  const notes: string[] = [];
  if (unmounted.length) notes.push(`${unmounted.length} route${unmounted.length === 1 ? " is" : "s are"} on a router nothing was seen to mount, so ${unmounted.length === 1 ? "it is" : "they are"} not in the list: ${unmounted.slice(0, 8).map((route) => `${route.method} ${route.path} (${route.source})`).join(", ")}${unmounted.length > 8 ? ", …" : ""}. Add the ones the application serves.`);
  const secrets = [...tree.keys()].filter(isEnvironmentFile);
  if (secrets.length) notes.push(`${secrets.join(", ")} ${secrets.length === 1 ? "is" : "are"} committed to Git. adopt does not read ${secrets.length === 1 ? "it" : "them"}, but anyone with the repository can: remove ${secrets.length === 1 ? "it" : "them"} and change the values that matter.`);
  if (data && prismaPackage && !["pg"].includes(data)) notes.push(`The project also uses ${OTHER_DATA[data]}. Praxis's rules allow database access only in a module's repository.ts, through Prisma.`);

  return {
    blockers,
    detected: {
      name: projectName(manifest.name, root),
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
      deployment: [...files.keys()].filter((file) => /^(\.github\/workflows\/.+|\.gitlab-ci\.yml|\.circleci\/.+|azure-pipelines\.yml|Dockerfile|Procfile|fly\.toml|render\.yaml|railway\.(json|toml)|app\.yaml|vercel\.json|(docker-)?compose(\.[\w-]+)?\.ya?ml)$/.test(file)).sort(),
      routes,
      notes,
    },
  };
}

function several(others: readonly string[]): Blocker {
  return {
    code: "several-applications",
    message: `The repository holds more than one package${others.length ? `: ${others.slice(0, 5).join(", ")}` : " (it is a workspace)"}. This release adopts a repository with one application.`,
    fix: "Wait for a release that adopts several applications, or move the backend to its own repository first.",
  };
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
  const named = [...(start ?? "").matchAll(/(?:^|\s)((?:\.\/)?[\w./-]+\.[cm]?[jt]s)\b/g)].map((match) => match[1].replace(/^\.\//, ""));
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
