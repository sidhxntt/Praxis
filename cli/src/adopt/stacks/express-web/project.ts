import path from "node:path";
import { FRONTENDS, otherPackages, packageRanges, packagesIn, workspaceThatLists } from "../../node";
import { below, Manifest, Project } from "../../repository";
import { withoutComments } from "../../routes";
import { claimsExpress, expressFolders } from "../express/detect";

/*
 * Which part of a repository is the backend and which is the frontend: two
 * packages in folders of their own, or one package that holds both.
 */

/**
 * Where dependencies are installed.
 * - "apart": the backend and the frontend each have a package.json and a lockfile;
 * - "workspace": two packages with one lockfile at the root;
 * - "one-package": one package.json for both, which stage 3 splits.
 */
export type Install = "apart" | "workspace" | "one-package";

export interface Parts {
  install: Install;
  /** Folders of the project; "" for its root. */
  backend: string;
  frontend: string;
}

/** Where Praxis's commands look for the two: verify, doctor, the generators and the agent files. */
export const BACKEND = "backend";
export const FRONTEND = "frontend";

/** "server/" for "server", "" for the root. */
export const inside = (folder: string): string => (folder ? `${folder}/` : "");

/** Settings of hosts, at the project's root. */
export const HOSTS = /^(?:netlify\.toml|vercel\.json|firebase\.json|railway\.(?:json|toml)|render\.yaml|fly\.toml|app\.yaml|Procfile)$/;

/** Files that say a folder holds a project of its own. */
const PROJECT = /(?:^|\/)(?:package\.json|pubspec\.yaml|Package\.swift|project\.yml|go\.mod|Cargo\.toml|pyproject\.toml|requirements\.txt|manage\.py|Gemfile|composer\.json|pom\.xml|build\.gradle(?:\.kts)?|[^/]+\.(?:csproj|sln|xcodeproj\/.+))$/;

export function manifestOf(project: Pick<Project, "files">, folder: string): Manifest {
  try {
    return JSON.parse(project.files.get(`${inside(folder)}package.json`) ?? "{}") as Manifest;
  } catch {
    return {};
  }
}

/** Packages with a web frontend, as folders. A phone app in React is none. */
function frontendFolders(project: Project, backends: readonly string[]): string[] {
  // With several, the one with the usual name is the one meant.
  const usual = (folder: string) => ["frontend", "web", "client"].includes(path.posix.basename(folder)) ? 0 : 1;
  return otherPackages(project)
    .map((file) => path.posix.dirname(file))
    .filter((folder) => !backends.includes(folder))
    .filter((folder) => {
      const packages = packagesIn(project.files.get(`${folder}/package.json`));
      return Object.keys(FRONTENDS).some((name) => packages.has(name)) && !packages.has("react-native") && !packages.has("expo");
    })
    .sort((left, right) => usual(left) - usual(right));
}

export interface Candidates {
  backends: string[];
  frontends: string[];
  /** Folders that hold another project. */
  others: string[];
}

export function candidates(project: Project): Candidates {
  const backends = expressFolders(project);
  const frontends = frontendFolders(project, backends);
  const own = [...backends, ...frontends].map(inside);
  const others = [...new Set([...project.tree.keys()].filter((file) => PROJECT.test(file) && file !== "package.json" && !own.some((folder) => file.startsWith(folder))).map((file) => file.replace(/\/[^/]+\.xcodeproj\/.*$/, "/x")).map((file) => path.posix.dirname(file)))].sort();
  return { backends, frontends, others };
}

const isWorkspace = (root: string, folders: readonly string[]) => folders.every((folder) => workspaceThatLists(root, folder) !== undefined);

/** One package.json with Express, which its code imports, and a frontend. */
const isOnePackage = (project: Project): boolean => {
  const packages = Object.keys(packageRanges(project.manifest));
  return claimsExpress(project) && packages.some((name) => name in FRONTENDS && name !== "vite");
};

/**
 * The two parts, when this repository is one project of the two. `asked`: a
 * person said so, with a configuration or by starting the adoption; without
 * it, folders of a repository that also holds other projects are left alone.
 */
export function partsOf(project: Project, asked = false): Parts | undefined {
  const { backends, frontends, others } = candidates(project);
  const pair = (backend: string, frontend: string): Parts => ({ install: isWorkspace(project.root, [backend, frontend]) ? "workspace" : "apart", backend, frontend });
  // As stage 3 leaves it, whatever the root still has.
  if (asked && backends.includes(BACKEND) && frontends.includes(FRONTEND)) return pair(BACKEND, FRONTEND);
  if (isOnePackage(project)) return { install: "one-package", backend: "", frontend: "" };
  if (!backends.length || !frontends.length || claimsExpress(project)) return undefined;
  const one = pair(backends[0], frontends[0]);
  if (asked || one.install === "workspace") return one;
  return backends.length === 1 && frontends.length === 1 && others.length === 0 ? one : undefined;
}

/* ----------------------------------------------- one package, two programs */

const SOURCE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;
/** Files only a browser's program has. */
const SCREEN = /\.(?:tsx|jsx|vue|svelte|astro|css|scss|sass|less|html|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mp4|webm)$/;
const IMPORT = /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|\brequire\(\s*)["']([^"'\n]+)["']/g;

/** compilerOptions.paths of the project's TypeScript settings and the aliases of its bundler, as prefixes: "@/" to "client/src/". */
function aliases(files: ReadonlyMap<string, string>): Array<[string, string]> {
  const found = new Map<string, string>();
  for (const [file, text] of files) {
    if (!/^(?:[^/]+\/)?tsconfig[^/]*\.json$/.test(file)) continue;
    const base = /"baseUrl"\s*:\s*"([^"]*)"/.exec(text)?.[1] ?? ".";
    for (const match of text.matchAll(/"([^"\s]+)\*"\s*:\s*\[\s*"([^"]*)\*"/g)) found.set(match[1], `${path.posix.join(path.posix.dirname(file), base, match[2])}`.replace(/\/?$/, "/"));
  }
  return [...found];
}

/** The files these ones import, and those import, and so on. */
function reachable(files: ReadonlyMap<string, string>, from: readonly string[]): Set<string> {
  const known = aliases(files);
  const seen = new Set<string>();
  const resolve = (file: string, specifier: string): string | undefined => {
    const alias = known.find(([prefix]) => specifier.startsWith(prefix));
    if (!specifier.startsWith(".") && !specifier.startsWith("/") && !alias) return undefined;
    const target = alias ? path.posix.join(alias[1], specifier.slice(alias[0].length)) : path.posix.join(path.posix.dirname(file), specifier);
    const stem = target.replace(/\.[cm]?jsx?$/, "");
    return [target, ...["ts", "tsx", "mts", "js", "jsx", "vue"].flatMap((extension) => [`${stem}.${extension}`, `${target}.${extension}`, `${target}/index.${extension}`])].find((candidate) => files.has(candidate));
  };
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!SOURCE.test(file)) return;
    for (const [, specifier] of withoutComments(files.get(file) ?? "").matchAll(IMPORT)) {
      const target = resolve(file, specifier);
      if (target) visit(target);
    }
  };
  for (const file of from) visit(file);
  return seen;
}

/** Where a frontend's framework finds its pages by itself. */
const PAGES = /^(?:src\/)?(?:app|pages)\/.+\.(?:tsx?|jsx?|astro|mdx?)$/;

/**
 * The files of one package that only the frontend uses: what its pages
 * import and the backend does not, and what only a browser shows. A file both
 * import is the backend's too, and is in `shared`.
 */
export function screens(project: Pick<Project, "files" | "tree">): { frontend: Set<string>; shared: string[]; root: string } {
  const { files, tree } = project;
  const pages = [...tree.keys()].filter((file) => /(?:^|\/)index\.html$/.test(file) && !/(?:^|\/)(?:public|dist|build|coverage)\//.test(file));
  const root = pages.length ? path.posix.dirname(pages.sort((a, b) => a.length - b.length)[0]).replace(/^\.$/, "") : "";
  const starts = pages.length
    ? pages.flatMap((page) => [...(files.get(page) ?? "").matchAll(/<script[^>]*\ssrc=["']\/?([^"']+)["']/g)].map((match) => path.posix.join(path.posix.dirname(page), match[1])))
    : [];
  // Angular writes the script into the page itself, so the usual names do.
  if (pages.length && starts.length === 0) starts.push(...["src/main", "main", "src/index"].flatMap((stem) => ["tsx", "jsx", "ts", "js"].map((extension) => `${inside(root)}${stem}.${extension}`)).filter((file) => files.has(file)));
  starts.push(...[...files.keys()].filter((file) => PAGES.test(file) && SCREEN.test(file)));
  const browser = reachable(files, starts);
  // Whatever no page imports runs on the server, and what it imports is the server's too.
  const server = reachable(files, [...files.keys()].filter((file) => SOURCE.test(file) && !SCREEN.test(file) && !browser.has(file) && !(root !== "" && file.startsWith(`${root}/`))));
  const frontend = new Set([...tree.keys()].filter((file) => !server.has(file) && (browser.has(file) || SCREEN.test(file) || (root !== "" && file.startsWith(`${root}/`)))));
  return { frontend, shared: [...browser].filter((file) => server.has(file)).sort(), root };
}

/** What is below a folder, as a project of its own. */
export function part(project: Project, folder: string): Project {
  const at = inside(folder);
  return {
    root: path.join(project.root, folder),
    place: { top: project.place.top, folder: path.posix.join(project.place.folder, folder) },
    tree: below(project.tree, at),
    files: below(project.files, at),
    manifest: manifestOf(project, folder),
  };
}
