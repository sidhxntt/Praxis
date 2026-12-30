import { CONFIG_FILE } from "../lifecycle/project";
import { FRONTENDS, OTHER_NODE, packageRanges, packagesIn } from "./node";
import { adoptable, STACKS } from "./registry";
import { below, Project, readProject } from "./repository";
import type { AdoptStack, Blocker, Detection } from "./stack";

/*
 * What praxiflow adopt can tell about a repository by reading it: which stack
 * it is, and by name what it is when no stack takes it. Nothing here writes a
 * file, runs the project's code or reads a .env file's contents.
 */

export interface Found extends Detection {
  /** The stack that read it; undefined when it is refused. */
  stack?: AdoptStack;
}

/**
 * `started`: the stack an adoption is for. It alone is asked then, because the
 * code changes while it goes on. `named`: the one a configuration describes,
 * which is asked first.
 */
export async function detect(root: string, started?: AdoptStack, named?: AdoptStack): Promise<Found> {
  let project: Project;
  try {
    project = await readProject(root);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return refused({ code: "package-json", file: "package.json", message: `package.json is not valid JSON: ${error.message}`, fix: "Correct it." });
  }
  const stacks = await Promise.all(STACKS.map(async (entry) => ({ name: entry.name, stack: await entry.load() })));
  const asked = [started, named].find((item) => item?.claims(project, true));
  const stack = started ? asked : asked ?? stacks.find((item) => item.stack.claims(project))?.stack;
  if (stack) return { ...(await stack.detect(project)), stack };

  const dependencies = new Set(Object.keys(packageRanges(project.manifest)));
  const other = Object.keys(OTHER_NODE).find((name) => dependencies.has(name));
  if (other) return refused(refusal(OTHER_NODE[other], false));
  const seen = new Set<string>();
  const inside = stacks.map(({ name, stack: item }) => ({ name, folders: item.folders(project).filter((folder) => !seen.has(folder) && seen.add(folder)) })).filter((item) => item.folders.length > 0);
  return { ...refused(inside.length ? inFolders(project, inside) : otherStack(project, dependencies)), notes: stacks.flatMap(({ stack: item }) => item.offer?.(project) ?? []) };
}

const refused = (blocker: Blocker): Found => ({ detected: null, notes: [], blockers: [blocker] });

/** Applications in folders, when the one looked at is none. */
function inFolders({ files }: Project, found: ReadonlyArray<{ name: string; folders: string[] }>): Blocker {
  const folders = found.flatMap((item) => item.folders);
  const adopted = folders.filter((item) => files.has(`${item}/${CONFIG_FILE}`));
  const open = folders.filter((item) => !adopted.includes(item));
  const where = found.map(({ name, folders: own }) => `${own.length === 1 ? `The ${name} application is` : `There are ${name} applications`} in ${own.join(", ")}.`).join(" ");
  if (open.length === 0) return { code: "already-praxis", file: `${adopted[0]}/${CONFIG_FILE}`, message: `${where} ${adopted.length === 1 ? "It is" : "They are"} a Praxis project already.`, fix: `Use praxiflow status --project ${adopted[0]}.` };
  return {
    code: "several-applications",
    message: `${where} Praxis adopts one application, in the folder it is in; the other folders stay as they are.`,
    fix: `Give its folder: ${open.map((item) => `praxiflow adopt --check --project ${item}`).join(", or ")}.`,
  };
}

/* ------------------------------------------- what it is, when it is refused */

const only = () => `This release adopts ${adoptable("and")} backends only.`;
const SUPPORTED = "praxiflow adopt never changes a project's framework.";

/** Languages Praxis does support, with another framework. */
const PRAXIS_USES: Readonly<Record<string, string>> = { Python: "Praxis's Python stack is Django", Go: "Praxis's Go stack is Gin" };

const refusal = (name: string, supported: boolean): Blocker => (supported
  ? { code: "stack-not-available", message: `This is a ${name} project. ${only()} ${name} is not available yet.`, fix: "Praxis generates new projects on this stack today; adopting one comes in a later release." }
  : { code: "stack-unsupported", message: `This is a ${name} project, and ${PRAXIS_USES[name] ?? `Praxis has no ${name} stack`}. ${SUPPORTED}`, fix: "Praxis supports Express, Django and Gin with PostgreSQL, Convex and Supabase." });

interface Stack {
  name: string;
  kind: "later" | "unsupported" | "frontend";
}

/**
 * What a project is by its own files, when no stack of the registry claims it.
 * A stack that is added claims what is "later" here under its name, so its
 * line is never reached then and can stay.
 */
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

function otherStack({ files, place: { folder } }: Project, dependencies: ReadonlySet<string>): Blocker {
  const stack = stackIn(files, dependencies);
  if (stack?.kind === "frontend") {
    return { code: "stack-unsupported", message: `This is a ${stack.name} project with no ${adoptable("or")} backend. ${only()}`, fix: "A frontend has no backend architecture to adopt. praxiflow feature works on it as it is." };
  }
  if (stack) return refusal(stack.name, stack.kind === "later");
  const folders = stacksInFolders(files);
  const found = folders.length ? ` Its folders hold ${folders.slice(0, 5).join(", ")}${folders.length > 5 ? ` and ${folders.length - 5} more` : ""}.` : "";
  return { code: "stack-unknown", message: `There is no backend Praxis knows ${folder ? `in ${folder}/` : "at the root of this repository"}.${found} ${only()}`, fix: `Praxis adopts one ${adoptable("or")} application at a time: at the repository's root, or in a folder of it given with --project.` };
}

/** "server (FastAPI)" for each folder, at most three deep, that has a project of its own. */
function stacksInFolders(files: ReadonlyMap<string, string>): string[] {
  const folders = new Set([...files.keys()].map((file) => /^((?:[^/]+\/){1,3})(?:package\.json|pyproject\.toml|requirements\.txt|go\.mod|manage\.py|Gemfile|Cargo\.toml|Package\.swift|pubspec\.yaml)$/.exec(file)?.[1]).filter((folder): folder is string => folder !== undefined));
  return [...folders].sort().flatMap((folder) => {
    const inside = below(files, folder);
    const stack = stackIn(inside, packagesIn(inside.get("package.json")));
    return stack ? [`${folder.slice(0, -1)} (${stack.name})`] : [];
  });
}
