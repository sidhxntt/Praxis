import path from "node:path";
import type { PackageManager } from "../../../config/schema";
import { parsePrismaModels } from "../../../generators/prisma";
import { CONFIG_FILE } from "../../../lifecycle/project";
import { deploymentFiles, folderBlockers } from "../../folder";
import { environmentNames, FRONTENDS, LOCKFILES, OTHER_NODE, otherPackages, packageRanges, packagesIn, reachesOutside, versionOf, workspaceThatLists } from "../../node";
import { committedSecrets, Project, projectName, writtenAddresses } from "../../repository";
import { withoutComments } from "../../routes";
import { composeImage, databaseVariables, isAddressPart, ServerDetected } from "../../server";
import type { Blocker, Detection } from "../../stack";
import { findRoutes } from "./routes";

/*
 * Whether a repository is an Express backend this release can adopt, and if
 * not, why and what to do. Adoption never upgrades a major version or changes
 * the language, the framework or the database: that comes first, on its own.
 */

export interface ExpressDetected extends ServerDetected {
  packageManager: PackageManager;
  versions: { express: string; prisma: string; typescript: string };
}

/** Data access that is not Prisma, by package. */
const OTHER_DATA: Readonly<Record<string, string>> = {
  typeorm: "TypeORM", sequelize: "Sequelize", "drizzle-orm": "Drizzle", knex: "Knex", "@mikro-orm/core": "MikroORM", kysely: "Kysely", mysql2: "MySQL", "better-sqlite3": "SQLite", pg: "node-postgres",
};

/**
 * Whether the project in `folder` ("" or "web/") is an Express application, by
 * its packages and, beside a frontend, its code: starters list packages they
 * never use.
 */
const usesExpress = (files: ReadonlyMap<string, string>, folder: string, dependencies: ReadonlySet<string>) =>
  dependencies.has("express") && (!Object.keys(FRONTENDS).some((name) => dependencies.has(name)) || [...files].some(([file, contents]) => file.startsWith(folder) && /\.[cm]?[jt]sx?$/.test(file) && /(?:from\s+|import\s+|import\(\s*|require\(\s*)["']express["']/.test(contents)));

/** Not one of the frameworks that use Express inside. */
export function claimsExpress({ files, manifest }: Project): boolean {
  const dependencies = new Set(Object.keys(packageRanges(manifest)));
  return !Object.keys(OTHER_NODE).some((name) => dependencies.has(name)) && usesExpress(files, "", dependencies);
}

export const expressFolders = (project: Project): string[] =>
  otherPackages(project).filter((file) => usesExpress(project.files, file.slice(0, -"package.json".length), packagesIn(project.files.get(file)))).map((file) => path.posix.dirname(file));

/** package.json files beside the application's own. */
function severalPackages(folder: string, others: readonly string[]): Blocker {
  return {
    code: "several-applications",
    message: `${folder ? `${folder}/` : "The repository"} holds more than one package${others.length ? `: ${others.slice(0, 5).join(", ")}` : " (it is a workspace)"}. Praxis adopts one application, in a folder that holds nothing else.`,
    fix: "Move the backend into a folder of its own first, with git mv, as a change of its own. Then adopt that folder: praxiflow adopt --check --project <folder>.",
  };
}

export async function detectExpress(project: Project): Promise<Detection<ExpressDetected>> {
  const { root, tree, files, manifest, place } = project;
  const { folder } = place;
  const ranges = packageRanges(manifest);
  const dependencies = new Set(Object.keys(ranges));
  const others = otherPackages(project);

  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });
  if (others.length || manifest.workspaces || files.has("pnpm-workspace.yaml")) blockers.push(severalPackages(folder, others));
  if (folder) blockers.push(...folderBlockers(place, reachesOutside(files, manifest), workspaceThatLists));
  const frontend = Object.keys(FRONTENDS).find((name) => dependencies.has(name) && name !== "vite");
  if (frontend) block("frontend-present", `package.json lists ${FRONTENDS[frontend]} beside Express, and this adoption is for a backend alone.`, "Adopt the two together: leave --config out, or give a configuration with shape \"fullstack\". Or move the frontend to a package of its own first.", { file: "package.json" });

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
  const separate = names.filter((name) => isAddressPart(name) && runtime.some(([, contents]) => withoutComments(contents).includes(name)));
  if (separate.length) block("database-parts", `The application builds its database address from parts (${separate.join(", ")}). Praxis's code and praxiflow verify read one address, from DATABASE_URL.`, "Read DATABASE_URL first, as a change of its own, and set it where the application runs.");
  const text = runtime.map(([, contents]) => withoutComments(contents)).join("\n");
  const listen = /\.listen\(\s*(\d{2,5})\b/.exec(text)?.[1] ?? /\bPORT\b[^\n]{0,20}?(?:\?\?|\|\|)\s*["']?(\d{2,5})/.exec(text)?.[1];
  const databaseNames = [...text.matchAll(/(?:connectionString|url)\s*:\s*(?:env\(\s*["'](\w+)|process\.env\.(\w+))/g), ...(schema ?? "").matchAll(/(?:url|directUrl|shadowDatabaseUrl)\s*=\s*env\(\s*"(\w+)"/g)]
    .map((match) => match[1] ?? match[2]);
  const { routes, unmounted } = findRoutes(new Map(runtime));

  const notes: string[] = [];
  if (unmounted.length) notes.push(`Nothing was seen to mount the router of these routes, so they are not in the list: ${unmounted.slice(0, 8).map((route) => `${route.method} ${route.path} (${route.source})`).join(", ")}${unmounted.length > 8 ? ", …" : ""}. Add the ones the application serves.`);
  notes.push(...committedSecrets(tree));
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
        databaseVariables: databaseVariables(names, databaseNames),
        postgresImage: composeImage(files),
      },
      environment: names,
      migrations,
      deployment: await deploymentFiles(project),
      routes,
    },
    notes,
  };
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
