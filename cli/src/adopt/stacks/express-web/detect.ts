import path from "node:path";
import { deploymentFiles, folderBlockers } from "../../folder";
import { LOCKFILES, OTHER_NODE, otherPackages, packageRanges, reachesOutside, workspaceThatLists } from "../../node";
import { committedSecrets, Project, projectName, readAlso, writtenAddresses } from "../../repository";
import { lineAt, routeOf, withoutComments } from "../../routes";
import { composeImage } from "../../server";
import type { Blocker, Detection } from "../../stack";
import { detectExpress, ExpressDetected } from "../express/detect";
import { FrontendDetected, frameworkOf, isPublicName, readFrontend } from "./frontend";
import { BACKEND, candidates, FRONTEND, HOSTS, inside, Install, manifestOf, part, Parts, partsOf, screens } from "./project";

/*
 * Express with a frontend: what Express alone needs of the backend, by the
 * same code, and what the frontend and the two together need.
 */

export interface ExpressWebDetected extends ExpressDetected {
  stack: "express-web";
  /** Its folder in the project; "" when it is the root. `app` is about this folder. */
  backend: string;
  install: Install;
  frontend: FrontendDetected;
}

/** What Express alone says about a frontend beside it, which is wanted here. */
const EXPECTED = new Set(["frontend-present", "workspace"]);

export function claimsExpressWeb(project: Project, asked = false): boolean {
  return !Object.keys(OTHER_NODE).some((name) => name in packageRanges(project.manifest)) && partsOf(project, asked) !== undefined;
}

/** The package manager whose lockfile is in this folder, else at the root. */
function managerOf({ tree }: Pick<Project, "tree">, folder: string) {
  const lock = (at: string) => LOCKFILES.find(([file]) => tree.has(`${inside(at)}${file}`))?.[1];
  return lock(folder) ?? lock("");
}

/** What a person can ask for in a repository that also holds other projects. */
export function offerExpressWeb(project: Project): string | undefined {
  const parts = partsOf(project, true);
  const { backends, frontends, others } = candidates(project);
  if (!parts || parts.install === "one-package" || backends.length > 1 || frontends.length > 1) return undefined;
  const found = frameworkOf(manifestOf(project, parts.frontend));
  if ("other" in found) return undefined;
  const config = {
    schemaVersion: 4,
    name: projectName(project.manifest.name, project.root),
    shape: "fullstack",
    frontend: { framework: found.framework },
    backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    packageManager: managerOf(project, parts.backend) ?? "npm",
  };
  const stay = others.length ? `; ${others.slice(0, 5).map((folder) => (folder === "." ? "the root" : `${folder}/`)).join(", ")} and every other folder stay as they are` : "";
  return `${parts.backend}/ and ${parts.frontend}/ can also be adopted together, as one project with its records at the root${stay}. They become ${BACKEND}/ and ${FRONTEND}/, where Praxis's commands look for them. The person decides that, so adopt does it only when asked: write this to a file outside the repository and run praxiflow adopt --check --config <file> here: ${JSON.stringify(config)}`;
}

export async function detectExpressWeb(project: Project): Promise<Detection<ExpressWebDetected>> {
  await readAlso(project, /\.(?:html|vue|svelte|astro)$/);
  const parts = partsOf(project, true)!;
  const { install } = parts;
  const blockers: Blocker[] = [];
  const block = (code: string, message: string, fix: string, file?: string) => blockers.push({ code, ...(file ? { file } : {}), message, fix });

  // One package: Express reads it without what only the browser gets.
  const own = install === "one-package" ? screens(project) : undefined;
  const express = await detectExpress(own ? without(project, own.frontend) : backendOf(project, parts));
  const detected = express.detected!;
  const at = (file: string) => path.posix.join(parts.backend, file);
  blockers.push(...express.blockers.filter((blocker) => !EXPECTED.has(blocker.code)).map((blocker) => (blocker.file ? { ...blocker, file: at(blocker.file) } : blocker)));

  const alone = parts.backend ? ` To adopt the backend alone: praxiflow adopt --check --project ${parts.backend}.` : "";
  if (!own) blockers.push(...togetherBlockers(project, parts, alone));
  if (project.place.folder) blockers.push(...folderBlockers(project.place, reachesOutside(project.files, project.manifest), workspaceThatLists));

  const manifest = own ? project.manifest : manifestOf(project, parts.frontend);
  const source = own ? { files: new Map([...project.files].filter(([file]) => own.frontend.has(file) || own.shared.includes(file) || /^(?:vite|next|astro|tailwind|postcss)\.config\.[cm]?[jt]s$/.test(file))), tree: project.tree } : part(project, parts.frontend);
  const found = frameworkOf(manifest);
  if ("other" in found) block("frontend-framework", `The frontend is ${found.other}. Praxis's frontends are Next.js, Vite with React, Vue, Astro and Angular.`, `praxiflow adopt never changes a project's framework.${alone}`, `${inside(parts.frontend)}package.json`);
  if (install === "apart") blockers.push(...writtenAddresses(source.files).map((blocker) => ({ ...blocker, file: `${parts.frontend}/${blocker.file}` })));

  const known = "other" in found ? { framework: "vite" as const, version: "" } : found;
  const frontend = readFrontend({
    files: source.files, names: own ? own.frontend : source.tree.keys(), manifest, packageManager: detected.packageManager, folder: parts.frontend, shared: own !== undefined, root: own?.root,
  }, known.framework, known.version);
  if (own) frontend.environment = [...new Set([...frontend.environment, ...detected.environment.filter(isPublicName)])].sort();

  const notes = express.notes.filter((note) => !note.startsWith("Committed to Git: "));
  notes.push(...committedSecrets(project.tree));
  if (parts.backend && parts.backend !== BACKEND) notes.push(`praxiflow adopt --project ${parts.backend} adopts the backend alone, and leaves ${parts.frontend}/ and the rest as they are.`);
  if (!frontend.build) notes.push("The frontend has no build command, so adopt cannot show that the same code gives the same pages. Name it under \"frontend\" in praxis.adoption.json if there is one.");
  if (own?.shared.length) notes.push(`The backend and the frontend both import ${own.shared.slice(0, 8).join(", ")}${own.shared.length > 8 ? " and others" : ""}. They become two packages, so each will need its own copy of what it uses.`);
  const routes = detected.routes.map((route) => ({ ...route, source: at(route.source) }));
  const served = servesSite(own ? without(project, own.frontend).files : part(project, parts.backend).files, frontend);
  if (served && !routes.some((route) => route.method === "GET" && route.path === "/")) routes.unshift({ method: "GET", path: "/", source: at(served) });
  const unanswered = frontend.requests.filter((request) => request.includes(" /") && !routeOf(routes, ...(request.split(" ") as [string, string])));
  if (unanswered.length) notes.push(`The frontend asks for ${unanswered.slice(0, 8).join(", ")}${unanswered.length > 8 ? " and others" : ""}, and no route that was found answers. Look for it before you confirm the list of routes.`);

  return {
    blockers,
    notes,
    detected: {
      ...detected,
      stack: "express-web",
      name: projectName(project.manifest.name, project.root),
      folder: project.place.folder || null,
      app: { ...detected.app, postgresImage: detected.app.postgresImage ?? composeImage(project.files) },
      environment: detected.environment.filter((name) => !own || !isPublicName(name)),
      deployment: await deployment(project, parts),
      routes,
      install,
      backend: parts.backend,
      frontend,
    },
  };
}

/** What two folders can have wrong that one cannot. */
function togetherBlockers(project: Project, { backend, frontend, install }: Parts, alone: string): Blocker[] {
  const blockers: Blocker[] = [];
  const { backends, frontends } = candidates(project);
  const settled = backend === BACKEND && frontend === FRONTEND;
  if (!settled && (backends.length > 1 || frontends.length > 1)) {
    const several = backends.length > 1 ? `${backends.length} Express applications (${backends.join(", ")})` : `${frontends.length} frontends (${frontends.join(", ")})`;
    blockers.push({ code: "several-applications", message: `There are ${several}. A Praxis project has one of each.`, fix: `Adopt the backend alone, in its folder: ${backends.map((folder) => `praxiflow adopt --check --project ${folder}`).join(", or ")}.` });
  }
  if (install === "workspace") {
    const members = otherPackages(project).map((file) => path.posix.dirname(file)).filter((folder) => folder !== backend && folder !== frontend && workspaceThatLists(project.root, folder));
    if (members.length) blockers.push({ code: "several-applications", message: `The workspace holds more packages: ${members.slice(0, 5).join(", ")}. A Praxis project has a backend and a frontend.`, fix: "Move what the two need of them into the two, as a change of its own." });
  } else {
    const manager = managerOf(project, backend);
    const lock = LOCKFILES.find(([file]) => project.tree.has(`${frontend}/${file}`))?.[1];
    if (!lock) blockers.push({ code: "no-lockfile", file: `${frontend}/package.json`, message: `There is no lockfile in ${frontend}/, so two installs can differ.`, fix: "Install the dependencies there and commit the lockfile." });
    else if (manager && lock !== manager) blockers.push({ code: "package-managers", file: `${frontend}/package.json`, message: `${backend}/ is installed with ${manager} and ${frontend}/ with ${lock}. Praxis's commands use one package manager for a project.`, fix: `Move one of them to the other's first, as a change of its own.${alone}` });
  }
  for (const [folder, wanted, what] of [[backend, BACKEND, "the Express application"], [frontend, FRONTEND, "the frontend"]]) {
    if (folder === wanted || ![...project.tree.keys()].some((file) => file.startsWith(`${wanted}/`))) continue;
    blockers.push({ code: "folder-taken", message: `Praxis's commands look for ${what} in ${wanted}/. It is in ${folder}/, and ${wanted}/ holds something else.`, fix: `Move ${what} to ${wanted}/ first, or what is there away, as a change of its own.${alone}` });
  }
  return blockers;
}

/** Where the backend serves files of the frontend, as "file:line". No route says so, and the tests must ask for them. */
function servesSite(files: ReadonlyMap<string, string>, { folder, output }: FrontendDetected): string | undefined {
  const names = [folder, output].filter(Boolean).map((name) => path.posix.basename(name)).filter((name) => name !== "..").map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  for (const [file, text] of files) {
    if (!/\.[cm]?[jt]s$/.test(file) || /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec|config)\./.test(file)) continue;
    const code = withoutComments(text);
    const call = /\bexpress\s*\.\s*static\s*\(|\.\s*sendFile\s*\(/.exec(code);
    if (call && new RegExp(`["'\`/](?:${names.join("|")})["'\`/]`).test(code)) return `${file}:${lineAt(code, call.index)}`;
  }
  return undefined;
}

/** The backend as Express alone reads it: with the lockfile of the workspace it is in. */
function backendOf(project: Project, { backend, install }: Parts): Project {
  const own = part(project, backend);
  if (install !== "workspace") return own;
  for (const [file] of LOCKFILES) {
    if (project.tree.has(file) && !own.tree.has(file)) own.tree.set(file, project.tree.get(file)!);
    if (project.files.has(file) && !own.files.has(file)) own.files.set(file, project.files.get(file)!);
  }
  return own;
}

const without = (project: Project, frontend: ReadonlySet<string>): Project => ({ ...project, files: new Map([...project.files].filter(([file]) => !frontend.has(file))) });

/** CI and hosting files that are there: of the two parts, and those outside them that name a folder which gets another name. */
async function deployment(project: Project, { backend, frontend }: Parts): Promise<string[]> {
  const found = new Set([...project.tree.keys()].filter((file) => HOSTS.test(file)));
  for (const folder of [...new Set([backend, frontend])]) for (const file of await deploymentFiles(part(project, folder))) found.add(path.posix.join(folder, file));
  const named = [backend, frontend].filter(Boolean).map((folder) => new RegExp(`["'\\s/=]${folder.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'\\s/]`));
  for (const [file, text] of project.files) {
    if (/^(?:\.github\/workflows\/.+|(?:docker-)?compose(?:\.[\w-]+)?\.ya?ml)$/.test(file)) found.add(file);
    // Hosts of static sites, whose settings name the frontend's folder.
    if (/(?:^|\/)(?:package\.json|(?:netlify|railway)\.toml|(?:firebase|vercel|railway)\.json|render\.yaml)$/.test(file) && named.some((pattern) => pattern.test(text)) && ![backend, frontend].some((folder) => folder && file.startsWith(`${folder}/`))) found.add(file);
  }
  return [...found].sort();
}
