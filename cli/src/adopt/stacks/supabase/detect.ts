import path from "node:path";
import type { PackageManager } from "../../../config/schema";
import { CONFIG_FILE } from "../../../lifecycle/project";
import { deploymentFiles, folderBlockers } from "../../folder";
import { FRONTENDS, LOCKFILES, OTHER_NODE, packageRanges } from "../../node";
import { committedSecrets, Project, projectName, readAlso, writtenAddresses } from "../../repository";
import { lineAt, withoutComments } from "../../routes";
import type { Blocker, Detected, Detection } from "../../stack";
import { checksJwt, configuredFunctions, parseSettings, textOf } from "./toml";

/*
 * Whether a repository is a Supabase backend this release can adopt: the
 * folder supabase/ with a migration history, and Edge Functions beside it. Its
 * migrations, its access rules and the names of its functions are taken as
 * they are.
 */

export const CONFIG = "supabase/config.toml";
export const FUNCTIONS = "supabase/functions";
export const MIGRATIONS = "supabase/migrations";
/** The names of the migrations, in the order they are applied. The CLI skips every other file of the folder. */
export const migrationsOf = (files: Iterable<string>): string[] => [...files].map((file) => /^supabase\/migrations\/(\d+_[^/]*\.sql)$/.exec(file)?.[1]).filter((name): name is string => name !== undefined).sort();

export interface EdgeFunction {
  /** Its folder, which is its address: /functions/v1/<name>. */
  name: string;
  verifyJwt: boolean;
  /** The file it starts from; null when there is none where config.toml or the CLI looks for it. */
  entry: string | null;
}

export interface SupabaseDetected extends Detected {
  stack: "supabase";
  packageManager: PackageManager;
  versions: {
    /** The major version of PostgreSQL config.toml names. */
    postgres: string | null;
    /** The version of supabase-js most functions import. */
    supabaseJs: string | null;
    /** The CLI in package.json; null when the project uses the one on the computer. */
    cli: string | null;
  };
  functions: EdgeFunction[];
  /** File names, in the order they are applied. */
  migrations: string[];
  tests: {
    /** The command that runs the functions' own tests; null when there are none. */
    functions: string | null;
    /** Whether supabase/tests has pgTAP suites. */
    database: boolean;
  };
  /** Names of the variables the functions and supabase/.env.example mention. Never their values. */
  environment: string[];
  /** CI and hosting files that are there already. */
  deployment: string[];
  /** Scripts that search the functions' code for Deno.env, to find the variables it reads: stage 3 moves those reads. */
  codeSearches: string[];
}

/** Provided to every function by the platform. */
export const PLATFORM_ENVIRONMENT = /^(?:SUPABASE_|DENO_|SB_)/;

/** An Express, Nest or other server beside supabase/ is asked about as that, not as a Supabase backend. */
export function claimsSupabase({ files, manifest }: Project): boolean {
  const packages = packageRanges(manifest);
  return files.has(CONFIG) && !("express" in packages) && !Object.keys(OTHER_NODE).some((name) => name in packages);
}

export const supabaseFolders = ({ files }: Project): string[] =>
  [...files.keys()].filter((file) => file.endsWith(`/${CONFIG}`)).map((file) => file.slice(0, -CONFIG.length - 1));

/** The functions: every folder with an entry file, and what config.toml says of it. */
export function edgeFunctions(files: Iterable<string>, settings: ReadonlyMap<string, string>): EdgeFunction[] {
  const known = new Set(files);
  const folders = [...known].map((file) => /^supabase\/functions\/([^/]+)\//.exec(file)?.[1]).filter((name): name is string => name !== undefined && !/^[._]/.test(name));
  return [...new Set([...folders, ...configuredFunctions(settings)])].sort().flatMap((name) => {
    const written = textOf(settings.get(`functions.${name}.entrypoint`));
    const places = written ? [path.posix.join("supabase", written)] : ["index.ts", "index.tsx", "index.js", "index.jsx", "index.mjs"].map((file) => `${FUNCTIONS}/${name}/${file}`);
    const entry = places.find((file) => known.has(file)) ?? null;
    // A folder of shared code or notes is no function; one config.toml names is.
    return entry || configuredFunctions(settings).includes(name) ? [{ name, verifyJwt: checksJwt(settings, name), entry }] : [];
  });
}

/** Names of the variables a function reads: Deno.env.get("X"), env.get("X") of what was passed on, and requireEnv(env, "X") of _shared/config.ts. */
export function functionVariables(source: string): string[] {
  return [...withoutComments(source).matchAll(/\b(?:\w*env\w*(?:\??\.\w+)*\??\.get\(\s*|(?:require|optional)Env\(\s*[\w.()]+,\s*)["'`]([A-Za-z_]\w*)["'`]/gi)].map((match) => match[1]);
}

/** Projects of another kind beside supabase/, by the file each starts with. */
const OTHER_PROJECT = /^(?:[^/]+\/){0,3}(?:package\.json|pubspec\.yaml|Package\.swift|go\.mod|manage\.py|pyproject\.toml|Gemfile|Cargo\.toml|composer\.json)$/;

export async function detectSupabase(project: Project): Promise<Detection<SupabaseDetected>> {
  const { root, tree, files, manifest, place } = project;
  const { folder } = place;
  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });

  let settings: ReadonlyMap<string, string> = new Map();
  try {
    settings = parseSettings(files.get(CONFIG) ?? "");
  } catch (error) {
    block("config-toml", `${CONFIG} cannot be read: ${(error as Error).message}.`, "Correct it; supabase start refuses it too.", { file: CONFIG });
  }

  // One backend, in a folder that holds nothing else: the records and the package.json Praxis adds speak for the whole of it.
  const packages = packageRanges(manifest);
  const frontend = Object.keys(FRONTENDS).find((name) => name in packages);
  const beside = [...tree.keys()].filter((file) => OTHER_PROJECT.test(file) && file !== "package.json" && !file.startsWith("supabase/"));
  const apart = "Give the backend a folder of its own first, as a change of its own: git mv supabase backend/supabase, with what builds and deploys it. Then adopt that folder: praxiflow adopt --check --project backend.";
  if (frontend) block("frontend-present", `package.json lists ${FRONTENDS[frontend]}, and supabase/ is beside it. This release adopts a Supabase backend on its own.`, apart, { file: "package.json" });
  if (beside.length) block("several-applications", `Beside supabase/ there is another project: ${beside.slice(0, 5).join(", ")}${beside.length > 5 ? ` and ${beside.length - 5} more` : ""}. Praxis adopts one application, in a folder that holds nothing else.`, apart, { file: beside[0] });

  // The database.
  const migrations = migrationsOf(tree.keys());
  const last = migrations[migrations.length - 1];
  if (!last) block("no-migrations", `There is no migration in ${MIGRATIONS}, so the database cannot be made again from the repository.`, "Write what the live database has into one first: supabase link, then supabase db pull. It asks whether to mark the new migration as applied: say yes.");
  else if (!/^\d{14}_.+/.test(last)) block("migration-names", `The last migration, ${last}, has no timestamp of 14 digits in its name, so a new one would not come after it.`, "Add a new migration first with supabase migration new, so that the last one has a timestamp. Never rename one that was applied.", { file: `${MIGRATIONS}/${last}` });
  const major = textOf(settings.get("db.major_version")) ?? null;
  if (major !== null && Number(major) < 15) block("database-version", `${CONFIG} names PostgreSQL ${major}. The checks and the generators need 15 or later.`, "Upgrade the project's database first, as a change of its own, then db.major_version.", { file: CONFIG });
  blockers.push(...writtenAddresses(files));

  // The functions.
  const functions = edgeFunctions(tree.keys(), settings);
  for (const item of functions) if (!item.entry) block("function-entry", `${CONFIG} has the function ${item.name}, and its entry file is not there.`, "Restore the file, or take the function out of config.toml if it is not deployed any more.", { file: CONFIG });
  const code = [...files].filter(([file]) => file.startsWith(`${FUNCTIONS}/`) && /\.[cm]?[jt]sx?$/.test(file));
  const outside = [...files].filter(([file]) => file.startsWith("supabase/") && /\.(?:[cm]?[jt]sx?|jsonc?)$/.test(file)).flatMap(([file, contents]) =>
    [...withoutComments(contents).matchAll(/(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|"\s*:\s*)["'](\.\.?\/[^"'\n]*)["']/g)]
      .filter((match) => !path.posix.join(path.posix.dirname(file), match[1]).startsWith("supabase/"))
      .map((match) => ({ file, line: lineAt(contents, match.index ?? 0), target: match[1] })));
  if (outside.length) block("outside-code", `supabase/ uses files outside itself: ${outside.slice(0, 5).map((item) => `${item.target} (${item.file}:${item.line})`).join(", ")}${outside.length > 5 ? ` and ${outside.length - 5} more` : ""}. praxiflow verify runs a copy of supabase/ alone, and so does this command.`, `Move what the functions share to ${FUNCTIONS}/_shared, as a change of its own.`, { file: outside[0].file, line: outside[0].line });
  if (folder) blockers.push(...folderBlockers(place, []));

  const notes: string[] = [];
  const live = [...files].filter(([file, contents]) => file.startsWith("supabase/") && /\.(?:sql|toml|[cm]?[jt]sx?)$/.test(file) && /\b[a-z]{20}\.supabase\.(?:co|in|red)\b/.test(contents)).map(([file]) => file);
  if (live.length) notes.push(`The live project's address is written in ${live.slice(0, 5).join(", ")}${live.length > 5 ? ` and ${live.length - 5} more` : ""}. In the copies it runs, adopt replaces it with a name no server has, so nothing there calls the live project.`);
  notes.push(...committedSecrets(tree));

  const variables = new Set(code.filter(([file]) => !isTestFile(file)).flatMap(([, contents]) => functionVariables(contents)));
  for (const match of (files.get("supabase/.env.example") ?? "").matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm)) variables.add(match[1]);
  for (const value of settings.values()) for (const match of value.matchAll(/env\(\s*([A-Za-z_]\w*)\s*\)/g)) variables.add(match[1]);

  return {
    blockers,
    detected: {
      stack: "supabase",
      name: projectName(manifest.name ?? textOf(settings.get("project_id")), root),
      folder: folder || null,
      packageManager: LOCKFILES.find(([file]) => tree.has(file))?.[1] ?? "npm",
      versions: { postgres: major, supabaseJs: clientVersion(files), cli: packages.supabase ?? null },
      functions,
      migrations,
      tests: { functions: testCommand(project), database: [...tree.keys()].some((file) => /^supabase\/tests\/.+\.(?:sql|pg)$/.test(file)) },
      environment: [...variables].filter((name) => !PLATFORM_ENVIRONMENT.test(name)).sort(),
      deployment: await deploymentFiles(project),
      codeSearches: await codeSearches(project),
    },
    notes,
  };
}

/** Deno.env in a script that is not JavaScript, or in a pattern (Deno\\.env): such a script reads code, and does not run it. */
async function codeSearches(project: Project): Promise<string[]> {
  await readAlso(project, /(?:^|\/)(?:[Mm]akefile|[Jj]ustfile)$|\.(?:sh|bash|zsh|py|rb)$/);
  return [...project.files].filter(([file, text]) => !file.startsWith("supabase/functions/") && !/(?:^|\/)\.env\.|\.(?:md|sql|toml)$/.test(file)
    && (/\.[cm]?[jt]sx?$/.test(file) ? /Deno\\+\.env/ : /Deno\\*\.env/).test(text)).map(([file]) => file).sort();
}

export const isTestFile = (file: string): boolean => /(?:^|[/._])tests?\.[cm]?[jt]sx?$|(?:^|\/)(?:__tests__|tests?)\//.test(file);

/** The version of supabase-js most import maps and imports name. */
function clientVersion(files: ReadonlyMap<string, string>): string | null {
  const found = new Map<string, number>();
  for (const [file, contents] of files) {
    if (!/\.(?:jsonc?|[cm]?[jt]sx?)$/.test(file) || /lock/.test(file)) continue;
    for (const match of contents.matchAll(/@supabase\/supabase-js@v?(\d+(?:\.\d+)*)/g)) found.set(match[1], (found.get(match[1]) ?? 0) + 1);
  }
  return [...found].sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? 1 : -1))[0]?.[0] ?? null;
}

/** How the functions are tested: with the deno.json at the root, the one of supabase/functions, or each function's own. */
function testCommand({ files, tree, manifest }: Project): string | null {
  const tests = [...tree.keys()].filter((file) => file.startsWith("supabase/") && /(?:^|[/._])test\.(?:[cm]?[jt]sx?)$/.test(file));
  if (tests.length === 0) return null;
  const scripts = (manifest.scripts ?? {}) as Record<string, string>;
  const written = [...Object.values(scripts), ...[...files].filter(([file]) => file.startsWith(".github/workflows/")).flatMap(([, contents]) => contents.split("\n"))]
    .map((line) => /(?:^|&&|\brun:)\s*(deno test\b[^&|;#\n]*)/.exec(line)?.[1].trim()).find((line) => line !== undefined);
  if (written) return written;
  const config = ["deno.json", "deno.jsonc"].find((file) => tree.has(file));
  if (config) return "deno test -A";
  const shared = ["deno.json", "deno.jsonc"].map((file) => `${FUNCTIONS}/${file}`).find((file) => tree.has(file));
  if (shared) return `deno test -A --config ${shared} ${FUNCTIONS}`;
  return [...new Set(tests.map((file) => path.posix.dirname(file)))].sort().map((directory) => {
    const own = ["deno.json", "deno.jsonc"].map((file) => `${directory}/${file}`).find((file) => tree.has(file));
    return `deno test -A ${own ? `--config ${own} ` : ""}${directory}`;
  }).join(" && ");
}
