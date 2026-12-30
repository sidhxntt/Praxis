import path from "node:path";
import { CONFIG_FILE } from "../../../lifecycle/project";
import { MIGRATION_TOOLS } from "../../../lifecycle/goProject";
import { deploymentFiles, folderBlockers } from "../../folder";
import { FRONTENDS, packagesIn } from "../../node";
import { committedSecrets, git, Place, Project, projectName, readAlso, readText, writtenAddresses } from "../../repository";
import { lineAt, withoutComments } from "../../routes";
import { composeImage, databaseVariables, isAddressPart, ServerDetected } from "../../server";
import type { Blocker, Detection } from "../../stack";
import { appliesMigrations, findMigrations, migrationTable, TOOL_NAMES, ToolName } from "./migrations";
import { findRoutes } from "./routes";
import { readSettings, ServerSettings } from "./settings";
import { GoProject, isGoCode, moduleOf, names, requirements } from "./source";

/*
 * Whether a repository is a Gin backend this release can adopt, and if not,
 * why and what to do. Adoption never upgrades Go or a major version, and never
 * changes the framework, the data access or the migration tool.
 */

export interface GinDetected extends ServerDetected {
  stack: "gin";
  packageManager: "go";
  versions: { go: string; gin: string; pgx: string };
  /** The module path in go.mod. */
  module: string;
  migrationTool: { name: ToolName; table?: string };
  /** The version of its library in go.mod; null when only its command is used. */
  migrationToolVersion: string | null;
  /** Where the migrations are, and whether the application applies them as it starts. */
  migrationFolder: string;
  migratesAtStart: boolean;
  /** The variable the application reads its database address from. */
  databaseVariable: string;
  settings: ServerSettings;
  /** Files of other commands: cmd/worker/main.go. */
  commands: string[];
  /** For a project in a folder: files elsewhere in the repository that name a path inside it. */
  outside: string[];
  /** It has a README.md of its own. */
  readme: boolean;
}

const GIN = "github.com/gin-gonic/gin";
const PGX = "github.com/jackc/pgx/v5";
/** Data access that is not pgx, by module. */
const OTHER_DATA: ReadonlyArray<[RegExp, string]> = [
  [/^gorm\.io\/|^github\.com\/jinzhu\/gorm/, "GORM"], [/^entgo\.io\/ent/, "Ent"], [/^github\.com\/uptrace\/bun/, "Bun"], [/^xorm\.io\//, "XORM"], [/^github\.com\/go-gorp\//, "Gorp"], [/^github\.com\/volatiletech\/sqlboiler/, "SQLBoiler"],
  [/^github\.com\/jmoiron\/sqlx/, "sqlx"], [/^github\.com\/lib\/pq/, "lib/pq"], [/^github\.com\/go-sql-driver\/mysql/, "MySQL"], [/sqlite/, "SQLite"], [/^github\.com\/microsoft\/go-mssqldb/, "SQL Server"],
];

const goMods = ({ files }: Project) => [...files.keys()].filter((file) => /(^|\/)go\.mod$/.test(file) && !/(^|\/)(vendor|testdata)\//.test(file));
const usesGin = (goMod: string | undefined) => requirements(goMod).direct.has(GIN);

export const claimsGin = ({ files }: Project): boolean => usesGin(files.get("go.mod"));
export const ginFolders = (project: Project): string[] => goMods(project).filter((file) => file !== "go.mod" && usesGin(project.files.get(file))).map((file) => path.posix.dirname(file));

const goVersion = (goMod: string) => /^go\s+(\d+\.\d+(?:\.\d+)?)/m.exec(goMod)?.[1] ?? "";
/** 1.25 for "1.25.3", as two numbers. */
const parts = (version: string): [number, number] => {
  const [major, minor] = version.replace(/^v/, "").split(".").map((item) => Number.parseInt(item, 10) || 0);
  return [major, minor ?? 0];
};
const older = (version: string, than: string): boolean => {
  const [[a, b], [c, d]] = [parts(version), parts(than)];
  return a < c || (a === c && b < d);
};

/** What the files adopt adds are written for. A minor version of these is its own change, made before. */
const NEEDED = { go: "1.25", gin: "1.9", pgx: "5.5" } as const;

export async function detectGin(project: Project): Promise<Detection<GinDetected>> {
  await readAlso(project, /\.go$/);
  const { root, tree, files, place } = project;
  const { folder } = place;
  const goMod = files.get("go.mod")!;
  const module = moduleOf(goMod);
  const { direct } = requirements(goMod);
  const code = new GoProject(files, module);

  const blockers: Blocker[] = [];
  const block = (id: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code: id, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });

  // What else is in the folder.
  const inside = folder ? `${folder}/` : "The repository";
  const others = goMods(project).filter((file) => file !== "go.mod");
  if (others.length || files.has("go.work")) {
    block("several-applications", `${inside} holds more than one Go module${others.length ? `: ${others.slice(0, 5).join(", ")}` : " (it has a go.work)"}. Praxis adopts one application, in a folder that holds nothing else.`, "Move the backend into a folder of its own first, with git mv, as a change of its own. Then adopt that folder: praxiflow adopt --check --project <folder>.");
  }
  const packages = [...files.keys()].filter((file) => /(^|\/)package\.json$/.test(file));
  const frontend = packages.flatMap((file) => Object.keys(FRONTENDS).filter((name) => packagesIn(files.get(file)).has(name)).slice(0, 1).map((name) => ({ file, name: FRONTENDS[name] })))[0];
  if (frontend) block("frontend-present", `${frontend.file} is a ${frontend.name} project. This release adopts a Gin backend on its own, in a folder that holds nothing else.`, "Move the backend into a folder of its own first, such as server/, with git mv, as a change of its own. Then adopt that folder: praxiflow adopt --check --project server.", { file: frontend.file });
  if (folder) {
    const outside = [...goMod.matchAll(/^\s*(?:replace\s+)?\S+(?:\s+v\S+)?\s+=>\s+(\.\.\/\S+)/gm)]
      .filter((match) => path.posix.normalize(match[1]).startsWith(".."))
      .map((match) => ({ file: "go.mod", line: lineAt(goMod, match.index! + match[0].length), target: match[1] }));
    blockers.push(...folderBlockers(place, outside, workspaceThatLists));
  }

  // The language and the framework.
  const version = goVersion(goMod);
  const tool = findMigrations(files, new Set(direct.keys()));
  const toolModule = tool.tool && [...direct].find(([name]) => name === MIGRATION_TOOLS[tool.tool!].module);
  const neededGo = tool.tool && !toolModule && older(NEEDED.go, MIGRATION_TOOLS[tool.tool].go) ? MIGRATION_TOOLS[tool.tool].go : NEEDED.go;
  if (!version || older(version, neededGo)) {
    block("go-version", `go.mod says go ${version || "nothing"}, and the files adopt adds need Go ${neededGo} or newer. That line also decides how the language and its library behave.`, `Set it to go ${neededGo}.0 or newer first, as a change of its own, and release it. Then run adopt again.`, { file: "go.mod" });
  }
  const gin = direct.get(GIN)!;
  if (older(gin, NEEDED.gin)) block("gin-version", `The project uses Gin ${gin}. Adoption needs Gin ${NEEDED.gin} or newer.`, "Upgrade Gin first, as a change of its own, and release it. Then run adopt again.", { file: "go.mod" });

  // The database.
  const pgx = direct.get(PGX) ?? "";
  const data = [...direct.keys()].flatMap((name) => OTHER_DATA.filter(([pattern]) => pattern.test(name)).map(([, label]) => label))[0];
  if (!pgx) {
    const mongo = [...direct.keys()].some((name) => name.startsWith("go.mongodb.org/mongo-driver"));
    const old = [...direct.keys()].find((name) => /^github\.com\/jackc\/pgx(\/v[1-4])?$/.test(name));
    if (mongo && !data) block("mongodb", "The project uses MongoDB. Praxis's server backends use PostgreSQL only.", "praxiflow adopt never changes a project's database, so this project cannot be adopted.", { file: "go.mod" });
    else if (old) block("pgx-version", `The project uses pgx ${direct.get(old)}. Adoption needs pgx 5.`, "Upgrade pgx to version 5 first, as a change of its own, and release it. Then run adopt again.", { file: "go.mod" });
    else block("no-pgx", `The project does not use pgx${data ? `; it uses ${data}` : ""}. Praxis's Gin backends keep their data in PostgreSQL through pgx.`, "praxiflow adopt never changes a project's data access, so this project cannot be adopted as it is.", { file: "go.mod" });
  } else if (older(pgx, NEEDED.pgx)) block("pgx-version", `The project uses pgx ${pgx}. Adoption needs pgx ${NEEDED.pgx} or newer.`, "Upgrade pgx first, as a change of its own.", { file: "go.mod" });

  // Its migrations.
  const text = [...files].filter(([file]) => isGoCode(file)).map(([file, contents]): [string, string] => [file, withoutComments(contents)]);
  const whole = text.map(([, contents]) => contents).join("\n");
  const folders = [...tool.folders.keys()].sort();
  const migrations = tool.folders.get(folders[0] ?? "") ?? [];
  if (tool.other) {
    block("migration-tool", `The project's migrations are ${tool.other}'s. This release adopts projects that use ${Object.values(TOOL_NAMES).join(" or ")}, because the project keeps its tool and the table that says what a live database has.`, "praxiflow adopt never changes a project's migration tool, so this project cannot be adopted as it is.");
  } else if (!tool.tool || migrations.length === 0) {
    block("no-migrations", `There is no migration history: no folder with ${tool.tool === "goose" ? "goose files (00001_name.sql with -- +goose Up)" : tool.tool ? "golang-migrate files (000001_name.up.sql)" : "files of goose or golang-migrate"}.`, "Create a baseline first: one migration with the tables the database has. Marking it as applied on a live database is your decision.");
  } else if (folders.length > 1) {
    block("migration-folders", `The project has migrations in more than one folder: ${folders.join(", ")}. Praxis keeps one history, in db/migrations.`, "Leave one, as a change of its own.");
  }
  if (tool.tool === "goose" && /\bgoose\.Add(Named)?Migration\w*\(/.test(whole)) {
    const file = text.find(([, contents]) => /\bgoose\.Add(Named)?Migration\w*\(/.test(contents))![0];
    block("go-migrations", "Some of the project's migrations are written in Go. The Praxis commands read and write SQL migrations.", "praxiflow adopt never changes a migration that may have been applied, so this project cannot be adopted as it is.", { file });
  }
  const taken = [...files].find(([file, contents]) => file.endsWith(".sql") && folders.includes(path.posix.dirname(file)) && /\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(?:\w+"?\."?)?(idempotency_keys|service_metadata)\b/i.test(contents));
  if (taken) {
    const table = /\b(idempotency_keys|service_metadata)\b/i.exec(taken[1])![1];
    block("idempotency-table", `A migration creates a table named ${table}. Praxis adds one with that name.`, "Rename the project's table first, with a migration of your own.", { file: taken[0] });
  }
  blockers.push(...writtenAddresses(new Map([...files].filter(([file]) => !file.endsWith("_test.go")))));
  if (!tree.has("go.sum")) block("no-lockfile", "There is no go.sum, so two builds can differ.", "Run go mod tidy and commit go.sum.");

  // How it runs: the command that builds Gin's engine.
  const mains = code.files.filter((file) => file.package === "main" && file.functions.some((item) => item.name === "main"));
  // A worker may import the features too; the server is the one that uses the package that makes the engine.
  const makesEngine = (name: string) => code.package(name).some((item) => /\bgin\.(New|Default)\(/.test(files.get(item.file) ?? ""));
  const near = mains.filter((file) => makesEngine(file.folder) || code.package(file.folder).some((item) => [...item.imports.values()].some((target) => { const own = code.folderOf(target); return own !== undefined && makesEngine(own); })));
  // main -> internal/app -> internal/http: then the ones that are closest to it.
  const steps = near.length ? [] : mains.map((file) => ({ file, far: code.distance(file.folder, makesEngine) })).filter((item) => item.far !== undefined);
  const serves = near.length ? near : steps.filter((item) => item.far === Math.min(...steps.map((other) => other.far!))).map((item) => item.file);
  if (serves.length > 1) block("several-applications", `The module has more than one command that serves HTTP with Gin: ${serves.map((file) => file.file).join(", ")}. Praxis adopts one application.`, "Give each a module and a folder of its own first, or join them, as a change of its own.");
  if (serves.length === 0) block("no-command", "No main function was found that uses Gin, so adopt cannot run the application to record what it does.", "Adopt the module that has the command.", { file: "go.mod" });
  const main = serves[0];

  const reached = main ? code.reach(main.folder) : new Set<string>();
  const running = text.filter(([file]) => reached.has(path.posix.dirname(file) === "." ? "" : path.posix.dirname(file)));
  const source = running.map(([, contents]) => contents).join("\n");
  const variables = environmentNames(files);
  const separate = variables.filter((name) => isAddressPart(name) && source.includes(`"${name}"`));
  const addresses = variables.filter((name) => /(DATABASE|POSTGRES|PG|DB)\w*_(URL|URI|DSN)$/.test(name) || /^(PG|DB|DATABASE)(URL|DSN)$/.test(name));
  if (separate.length && !addresses.some((name) => source.includes(`"${name}"`))) {
    block("database-parts", `The application builds its database address from parts (${separate.join(", ")}). Praxis's code and praxiflow verify read one address, from DATABASE_URL.`, "Read DATABASE_URL first, as a change of its own, and set it where the application runs.");
  }
  const { routes, unmounted, unread } = findRoutes(code);

  const notes: string[] = [];
  const show = (list: ReadonlyArray<{ method: string; path: string; source: string }>) => `${list.slice(0, 8).map((route) => `${route.method} ${route.path} (${route.source})`).join(", ")}${list.length > 8 ? ", …" : ""}`;
  if (unmounted.length) notes.push(`Nothing was seen to hand these routes a router, so they are not in the list: ${show(unmounted)}. Add the ones the application serves.`);
  if (unread.length) notes.push(`The path of the routes registered here is made while the application runs, so they are not in the list or not complete: ${unread.slice(0, 8).join(", ")}${unread.length > 8 ? ", …" : ""}.`);
  notes.push(...committedSecrets(tree));
  if (data && pgx) notes.push(`The project also uses ${data}. Praxis's rules allow database access only in a module's repository.go, through pgx.`);
  const tagged = [...new Set(code.files.filter((file) => reached.has(file.folder) && file.tags && !/^!?(linux|darwin|windows|unix|cgo|ignore)\b/.test(file.tags)).map((file) => file.tags!.replace(/^!/, "")))].sort();
  if (tagged.length) notes.push(`Some files are built only with a tag: ${tagged.join(", ")}. app.build decides which application is recorded: add -tags ${tagged.join(",")} there if the tests need it, such as a sign-in for tests.`);
  const table = tool.tool && migrationTable(whole, tool.tool);
  const port = portOf(source);
  const place_ = main ? (main.folder ? `./${main.folder}` : ".") : "";

  return {
    blockers,
    detected: {
      stack: "gin",
      name: projectName(moduleName(module), root),
      folder: folder || null,
      packageManager: "go",
      versions: { go: version, gin, pgx },
      app: {
        entry: main?.file ?? null,
        // A folder Go does not read, so the program is no part of ./...
        build: main ? `go build -o ${PROGRAM} ${place_}` : null,
        start: [port.assign, PROGRAM, ...programArguments(files)].filter(Boolean).join(" "),
        test: [...files.keys()].some((file) => file.endsWith("_test.go")) ? "go test ./..." : null,
        portVariable: port.variable,
        port: port.number,
        databaseVariables: databaseVariables(variables, addresses),
        postgresImage: composeImage(files),
      },
      environment: variables,
      migrations,
      deployment: await deploymentFiles(project),
      routes: routes.map(({ method, path: address, source: where }) => ({ method, path: address, source: where })),
      module,
      migrationTool: { name: tool.tool ?? "golang-migrate", ...(table ? { table } : {}) },
      migrationToolVersion: toolModule?.[1] ?? null,
      migrationFolder: folders[0] ?? "",
      migratesAtStart: appliesMigrations(source),
      databaseVariable: names(source, "DATABASE_URL") ? "DATABASE_URL" : addresses.find((name) => names(source, name)) ?? "DATABASE_URL",
      settings: readSettings(code, reached),
      commands: mains.filter((file) => file !== main).map((file) => file.file),
      outside: folder ? pathsNamedOutside(place, tree.keys()) : [],
      readme: tree.has("README.md"),
    },
    notes,
  };
}

/** Folders of a Go project that stage 3 leaves where they are. */
const STAYS = /^(docs|test|openapi|scripts|vendor|\.[^/]*)$/;

/** Files elsewhere in the repository that name a folder of the project, such as a web client that imports its texts: they break when it moves. */
function pathsNamedOutside({ top, folder }: Place, files: Iterable<string>): string[] {
  const inside = [...new Set([...files].filter((file) => file.includes("/")).map((file) => file.split("/")[0]))].filter((name) => !STAYS.test(name));
  if (inside.length === 0) return [];
  // Only names of files come back. A file with values of the environment is not looked at.
  const { output } = git(top, "grep", "-l", "-z", "-I", "-F", ...inside.flatMap((name) => ["-e", `${folder}/${name}/`]), "--", ".", `:(exclude)${folder}/`, ":(exclude,glob)**/.env*", ":(exclude,glob)**/*.env", ":(exclude,glob)**/*.env.*");
  return output.split("\0").filter(Boolean).map((file) => path.posix.relative(folder, file)).sort();
}

/** Where adopt builds the application. */
export const PROGRAM = "./.praxis-adopt/app";

/** The go.work above that lists the module's folder: the build then reads other modules from beside it. */
function workspaceThatLists(directory: string, folder: string): string | undefined {
  const text = readText(path.join(directory, "go.work"));
  return text && [...text.matchAll(/^\s*(?:use\s+)?\.\/(\S+?)\/?\s*$/gm)].some((match) => match[1] === folder) ? "go.work" : undefined;
}

/** shop-server for github.com/acme/shop/server: "server" alone says little. */
function moduleName(module: string): string {
  const segments = module.split("/").filter((part) => !/^v\d+$/.test(part));
  const last = segments[segments.length - 1] ?? "";
  return /^(server|backend|api|app|service|core|go|src)$/.test(last) && segments.length > 2 ? `${segments[segments.length - 2]}-${last}` : last;
}

/** Names of environment variables: from .env.example, and texts written like one where the code reads the environment. */
function environmentNames(files: ReadonlyMap<string, string>): string[] {
  const names = new Set<string>();
  for (const [file, contents] of files) {
    if (/(^|\/)\.env\.(example|sample|template)$/.test(file)) for (const match of contents.matchAll(/^\s*#?\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=/gm)) names.add(match[1]);
    if (!file.endsWith(".go") || /(^|\/)(vendor|testdata)\//.test(file)) continue;
    const source = withoutComments(contents);
    for (const match of source.matchAll(/\bos\.(?:Getenv|LookupEnv)\(\s*"(\w+)"/g)) names.add(match[1]);
    for (const match of source.matchAll(/\b(?:env|envconfig|envDefault|mapstructure):"([A-Z][A-Z0-9_]*)/g)) names.add(match[1]);
    // env.get("MAIL_KEY"), required(env, "MAIL_KEY"): what was read once is handed on as a map.
    if (!file.endsWith("_test.go")) for (const match of source.matchAll(/\b\w*(?:[eE]nv|[gG]et|[lL]ookup|[rR]equired|[mM]ust)\w*(?:\.\w+)?\(\s*(?:[\w.]+\s*,\s*)*"([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)"/g)) names.add(match[1]);
    if (file.endsWith("_test.go") || !/\bos\.(?:Getenv|LookupEnv|Environ)\b|\bviper\.|\benvconfig\b|caarlos0\/env/.test(source)) continue;
    // get("PORT", "3000") and env["MAIL_FROM"]: helpers of the project's own.
    for (const match of source.matchAll(/[([]\s*"([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|PORT)"\s*[,)\]]/g)) names.add(match[1]);
  }
  return [...names].sort();
}

/** The variable that sets the port, or that holds an address such as ":8080", and the port without it. */
function portOf(source: string): { variable: string | null; number: number; assign: string } {
  const candidates = [...source.matchAll(/"((?:[A-Z][A-Z0-9]*_)*PORT)"/g)].map((match) => match[1]).filter((name) => !/(METRICS|DEBUG|PPROF|DB|DATABASE|PG|POSTGRES|REDIS|SMTP|MAIL|GRPC|ADMIN)/.test(name));
  const variable = ["PORT", "HTTP_PORT", "SERVER_PORT", "API_PORT", "APP_PORT"].find((name) => candidates.includes(name)) ?? candidates[0];
  const near = (name: string) => new RegExp(`"${name}"[^\\n]{0,60}?"?:?\\b(\\d{2,5})\\b`).exec(source)?.[1] ?? new RegExp(`"${name}"[\\s\\S]{0,160}?"[\\w.]*:?(\\d{4,5})"`).exec(source)?.[1];
  const fixed = /\bAddr:\s*"[\w.]*:(\d{2,5})"/.exec(source)?.[1] ?? /\.Run\(\s*"[\w.]*:(\d{2,5})"/.exec(source)?.[1] ?? /ListenAndServe\(\s*"[\w.]*:(\d{2,5})"/.exec(source)?.[1];
  if (variable) return { variable, number: Number(near(variable) ?? fixed ?? 8080), assign: "" };
  const address = /"((?:[A-Z][A-Z0-9]*_)*(?:ADDR|ADDRESS|LISTEN))"/.exec(source)?.[1];
  // The shell gives the variable an address with the port adopt chooses.
  if (address && !/(METRICS|DB|DATABASE|REDIS|SMTP|GRPC)/.test(address)) return { variable: "PORT", number: Number(near(address) ?? fixed ?? 8080), assign: `${address}=":$PORT"` };
  // r.Run() listens on PORT, or 8080.
  if (/\.Run\(\s*\)/.test(source)) return { variable: "PORT", number: 8080, assign: "" };
  return { variable: null, number: Number(fixed ?? 8080), assign: "" };
}

/** What the image gives the program: serve, in ENTRYPOINT ["/app", "serve"]. */
export function programArguments(files: ReadonlyMap<string, string>): string[] {
  const docker = files.get("Dockerfile") ?? "";
  const command = [...docker.matchAll(/^(ENTRYPOINT|CMD)\s+(\[.*\])\s*$/gm)];
  const list = (name: string): string[] => {
    try {
      return (JSON.parse(command.filter((match) => match[1] === name).pop()?.[2] ?? "[]") as unknown[]).map(String);
    } catch {
      return [];
    }
  };
  const all = [...list("ENTRYPOINT"), ...list("CMD")];
  // ["sh", "-c", ...] gives its arguments to the shell.
  return /(^|\/)(ba|da)?sh$|(^|\/)(tini|dumb-init)$/.test(all[0] ?? "") ? [] : all.slice(1).filter((item) => /^[\w.:=/-]+$/.test(item));
}
