import path from "node:path";
import type { PackageManager } from "../../../config/schema";
import { parseYaml } from "../../../lifecycle/client/yaml";
import { CONFIG_FILE } from "../../../lifecycle/project";
import { deploymentFiles, folderBlockers } from "../../folder";
import { environmentNames, LOCKFILES, otherPackages, packageRanges, packagesIn, reachesOutside, versionOf, workspaceThatLists } from "../../node";
import { committedSecrets, Project, projectName, readAlso } from "../../repository";
import { AppRoute, lineAt, withoutComments } from "../../routes";
import type { Blocker, Detected, Detection } from "../../stack";
import { ConvexFunction, readCrons, readFunctions, readRoutes, readTables } from "./functions";
import { localCommand } from "./state";

/*
 * Whether a repository is a Convex backend this release can adopt, and if not,
 * why and what to do. A frontend beside it is no obstacle: it stays as it is.
 */

export interface ConvexDetected extends Detected {
  stack: "convex";
  packageManager: PackageManager;
  versions: { convex: string; convexTest: string | null; typescript: string | null };
  /** The project's own commands, run in every stage. */
  app: { build: string | null; test: string | null };
  functions: ConvexFunction[];
  routes: AppRoute[];
  crons: string[];
  tables: string[];
  environment: string[];
  authConfig: string | null;
  vitestConfig: string | null;
  deployment: string[];
}

/** convex.config.ts can declare variables, and the generated env object is typed from it, from here on. */
const OLDEST = [1, 39];
/** The tables of Praxis's rate limiter and idempotency store. */
export const FOUNDATION_TABLES = ["rateLimits", "idempotencyKeys"];

const hasFunctions = (files: ReadonlyMap<string, string>, folder: string) => [...files.keys()].some((file) => file.startsWith(`${folder}convex/`) && file.endsWith(".ts"));

export const claimsConvex = ({ files, manifest }: Project): boolean => "convex" in packageRanges(manifest) || hasFunctions(files, "");

export const convexFolders = (project: Project): string[] =>
  otherPackages(project).map((file) => path.posix.dirname(file)).filter((folder) => hasFunctions(project.files, `${folder}/`) && packagesIn(project.files.get(`${folder}/package.json`)).has("convex"));

/** The installed version by the lockfile, else the lowest the range allows. */
function versionIn({ root, files }: Project, name: string, range: string): string | undefined {
  const found = [
    [/^bun\.lock$/, new RegExp(`"${name}": \\["${name}@(\\d[^"]*)"`)],
    [/^yarn\.lock$/, new RegExp(`^"?${name}@[^\\n]*:\\n\\s+version:?\\s+"?(\\d[^"\\s]*)`, "m")],
    [/^pnpm-lock\.yaml$/, new RegExp(`^\\s+'?/?${name}@(\\d+\\.\\d+\\.\\d+)`, "m")],
  ] as const;
  for (const [file, pattern] of found) {
    const locked = [...files].find(([item]) => file.test(item));
    const version = locked && pattern.exec(locked[1])?.[1];
    if (version) return version;
  }
  const lock = files.get("package-lock.json");
  return (lock && versionOf(root, name, "", lock)) || versionOf(root, name, range, lock);
}

const jsonIn = (text: string | undefined): Record<string, any> => {
  try {
    return JSON.parse(withoutComments(text ?? "{}")) as Record<string, any>;
  } catch {
    return {};
  }
};

/** pnpm keeps other settings in this file too, also for a project of one package. */
function listsPackages(workspace: string | undefined): boolean {
  try {
    const { packages } = (parseYaml(workspace ?? "{}") ?? {}) as { packages?: unknown };
    return Array.isArray(packages) && packages.some((item) => item !== ".");
  } catch {
    return true;
  }
}

export async function detectConvex(project: Project): Promise<Detection<ConvexDetected>> {
  await readAlso(project, /^(?:bun|yarn)\.lock$/);
  const { root, tree, files, manifest, place } = project;
  const { folder } = place;
  const ranges = packageRanges(manifest);
  const inside = [...files.keys()].filter((file) => file.startsWith("convex/") && !file.startsWith("convex/_generated/"));

  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, where: { file?: string; line?: number } = {}) => blockers.push({ code, ...where, message, fix });
  if (files.has(CONFIG_FILE)) block("already-praxis", `The project already has ${CONFIG_FILE}, so it is a Praxis project.`, "Use praxiflow status, and praxiflow upgrade to move it to this version.", { file: CONFIG_FILE });
  if (manifest.workspaces || listsPackages(files.get("pnpm-workspace.yaml"))) {
    block("several-applications", `${folder ? `${folder}/` : "The repository"} is a workspace of several packages. Praxis adopts one application, with a lockfile of its own.`, "Give the Convex backend a folder with its own package.json and lockfile first, outside the workspace, as a change of its own. Then adopt that folder: praxiflow adopt --check --project <folder>.");
  }
  if (folder) blockers.push(...folderBlockers(place, reachesOutside(files, manifest), workspaceThatLists));

  // Where the functions are, and in what.
  const settings = jsonIn(files.get("convex.json"));
  const elsewhere = typeof settings.functions === "string" && !/^(\.\/)?convex\/?$/.test(settings.functions);
  if (elsewhere) block("functions-folder", `convex.json keeps the functions in ${settings.functions}. The Praxis commands work on convex/ at the project's root.`, "Move that folder to convex/ and take \"functions\" out of convex.json first, as a change of its own. No function's path changes by that.", { file: "convex.json" });
  else if (!inside.some((file) => /\.[cm]?[jt]sx?$/.test(file))) block("no-functions", "package.json lists convex, but there are no functions in convex/.", "praxiflow adopt brings a backend onto the architecture. A client of a Convex backend in another repository has nothing to adopt.");
  const javascript = inside.filter((file) => /\.[cm]?jsx?$/.test(file));
  if (javascript.length) block("not-typescript", `Functions in JavaScript: ${javascript.slice(0, 5).join(", ")}${javascript.length > 5 ? ` and ${javascript.length - 5} more` : ""}. Praxis's Convex backends are TypeScript only.`, "Rename these files to .ts and give them types first, as a change of its own. A function's path does not change by that.", { file: javascript[0] });

  const component = inside.find((file) => /^convex\/.+\/convex\.config\.ts$/.test(file));
  if (component) block("local-component", `${path.posix.dirname(component)}/ is a Convex component of its own. In convex/, Praxis takes every folder for a feature of the application.`, "Move the component out of convex/ first, such as to components/, and correct its import in convex/convex.config.ts, as a change of its own. Its name and its data stay the same.", { file: component });

  // The data contract, and what Convex generates from the code.
  const tables = readTables(files);
  if (!elsewhere && inside.length && !files.has("convex/schema.ts")) block("no-schema", "There is no convex/schema.ts. The architecture rests on it, and adding one makes Convex check every document from then on.", "Write the schema first, as a change of its own, and deploy it: the Convex dashboard can generate one from the data.");
  const taken = FOUNDATION_TABLES.filter((name) => tables.includes(name));
  if (taken.length) block("foundation-tables", `The schema already has ${taken.length === 1 ? "a table" : "tables"} named ${taken.join(" and ")}. Praxis's rate limiter and idempotency store keep their data in tables of those names.`, "Rename the project's own first, with a migration of its documents, as a change of its own.", { file: "convex/schema.ts" });
  const form = settings.codegen as { staticApi?: boolean; staticDataModel?: boolean; fileType?: string } | undefined;
  if (form && (form.staticApi || form.staticDataModel || form.fileType === "ts")) {
    block("generated-form", "convex.json asks Convex for generated code in another form (codegen). The Praxis commands read and check convex/_generated in the form Convex writes by default.", "Take \"codegen\" out of convex.json and generate again, as a change of its own.", { file: "convex.json" });
  } else if (!elsewhere && inside.length && !["api.d.ts", "api.js", "dataModel.d.ts", "server.d.ts", "server.js"].every((file) => tree.has(`convex/_generated/${file}`))) {
    block("no-generated-code", "convex/_generated is not in Git. The code does not compile without it, and adopt runs the committed project.", "Run npx convex dev once and commit convex/_generated, as Convex advises. Take it out of .gitignore.");
  }

  // Versions. An upgrade comes first and alone.
  const convex = ranges.convex === undefined ? undefined : versionIn(project, "convex", ranges.convex);
  const [major, minor] = (convex ?? "").split(".").map(Number);
  if (ranges.convex === undefined) block("no-convex", "package.json does not list the convex package.", "Install it: the functions, the checks and the local backend adopt runs need it.", { file: "package.json" });
  else if (convex === undefined || Number.isNaN(major)) block("convex-version", `The version of convex cannot be read from package.json (${ranges.convex}).`, "Name a version, such as \"^1.52.0\".", { file: "package.json" });
  else if (major > OLDEST[0]) block("convex-version", `The project uses Convex ${major}, which is newer than the Convex 1 this version of Praxis writes code for.`, "Wait for a Praxis release that supports it.", { file: "package.json" });
  else if (minor < OLDEST[1]) block("convex-version", `The project uses Convex ${convex}. Adoption needs ${OLDEST.join(".")} or later: from then on a backend can declare its variables, which Praxis's code reads.`, "Upgrade convex first, as a change of its own, and release it. Then run adopt again.", { file: "package.json" });

  // A deployment's address in the code: the project's tests could reach it from the copy.
  for (const [file, contents] of files) {
    if (!/\.[cm]?[jt]sx?$/.test(file) || /(^|\/)(tests?|__tests__|__mocks__)\/|\.(test|spec)\.|^convex\/_generated\//.test(file)) continue;
    const text = withoutComments(contents);
    const address = /["'`]https:\/\/(?!(?:example|your|my|test|happy-animal|dummy|placeholder)\b)[a-z]+-[a-z]+-\d+\.convex\.(?:cloud|site)/.exec(text);
    if (address) block("deployment-address", "The address of a Convex deployment is written in this file, so adopt cannot be sure the project's own tests and scripts stay away from it.", "Read it from an environment variable instead, as a change of its own.", { file, line: lineAt(text, address.index) });
  }

  // How it is built and tested.
  const lock = LOCKFILES.find(([file]) => tree.has(file));
  if (!lock) block("no-lockfile", "There is no lockfile, so two installs can differ.", "Install the dependencies and commit the lockfile.");
  const packageManager = lock?.[1] ?? "npm";
  const scripts = (manifest.scripts ?? {}) as Record<string, string>;
  const own = (name: string) => (scripts[name] && !/no test specified/.test(scripts[name]) ? `${packageManager} run ${name}` : null);
  const code = [...files].filter(([file]) => /\.[cm]?[jt]sx?$/.test(file) && !/(^|\/)(tests?|__tests__)\/|\.(test|spec)\./.test(file));
  const named = code.filter(([file]) => file.startsWith("convex/")).flatMap(([, text]) => [...withoutComments(text).matchAll(/\benv\.([A-Z][A-Z0-9_]*)\b/g)].map((match) => match[1]));
  const { functions } = readFunctions(files);

  const notes = committedSecrets(tree);
  if (functions.length === 0 && blockers.length === 0) notes.push("No function was found by reading the code. The first praxiflow adopt --next asks a local backend for the list.");
  const app = { build: localCommand(own("build"), scripts), test: localCommand(own("test"), scripts) };
  for (const name of ["build", "test"] as const) {
    if (app[name] !== own(name)) notes.push(`The script "${name}" works on a Convex deployment, and adopt runs nothing that does. It takes ${app[name] ? `"${app[name]}" instead` : `no ${name} command`}; set "app.${name}" in praxis.adoption.json to another part of it that needs no deployment. The script stays as it is.`);
  }
  const tested = ranges["convex-test"] === undefined ? undefined : versionIn(project, "convex-test", ranges["convex-test"]);
  if (tested && /^0\.0\.\d+$/.test(tested) && Number(tested.split(".")[2]) < 59) notes.push(`convex-test ${tested} gives a function no request id, which the test of a public HTTP route that praxiflow add function writes asks for. Upgrade convex-test to 0.0.59 or later, with convex 1.43 or later, before you add one. The adoption does not need it.`);
  const others = otherPackages(project);
  if (others.length && !manifest.workspaces) notes.push(`These packages are not part of the adoption and stay as they are: ${others.slice(0, 5).join(", ")}${others.length > 5 ? ` and ${others.length - 5} more` : ""}.`);

  return {
    blockers,
    notes,
    detected: {
      stack: "convex",
      name: projectName(manifest.name, root),
      folder: folder || null,
      packageManager,
      versions: { convex: convex ?? ranges.convex ?? "", convexTest: ranges["convex-test"] ?? null, typescript: ranges.typescript ?? null },
      app,
      functions,
      routes: readRoutes(files),
      crons: readCrons(files),
      tables,
      environment: [...new Set([...named, ...environmentNames(code, files)])].filter((name) => !PROVIDED.test(name)).sort(),
      authConfig: ["convex/auth.config.ts", "convex/auth.config.js"].find((file) => files.has(file)) ?? null,
      vitestConfig: [...files.keys()].find((file) => /^vitest\.config\.[cm]?[jt]s$/.test(file)) ?? [...files.keys()].find((file) => /^vite\.config\.[cm]?[jt]s$/.test(file) && /\btest\s*:/.test(files.get(file)!)) ?? null,
      deployment: await deploymentFiles(project),
    },
  };
}

/** Set by Convex, the deployment or the runner, never by the person. */
const PROVIDED = /^(CONVEX_(CLOUD_URL|SITE_URL|DEPLOYMENT|DEPLOY_KEY|AGENT_MODE|SELF_HOSTED_\w+|INSTANCE_\w+)|NODE_ENV|CI|PORT|TZ|HOME|PATH|USER|NEXT_RUNTIME)$/;
