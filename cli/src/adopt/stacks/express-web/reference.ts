import path from "node:path";
import { validateConfig } from "../../../config/schema";
import type { Tree, TreeFile } from "../../../lifecycle/tree";
import { frozenInstall } from "../../../verify/commands";
import { composeServed } from "../../foundation";
import { REPOSITORY, workflowFor } from "../../folder";
import { below } from "../../repository";
import { matchingAsBefore, repositoryFiles } from "../express/index";
import { BACKEND, FRONTEND } from "./project";
import type { ExpressWebState } from "./state";

/*
 * The folder with what Praxis writes for a new project, as the agent of this
 * one needs it: without a frontend, and with the backend's own Dockerfile and
 * CI for a backend that is installed in its folder.
 */

const text = (contents: string): TreeFile => ({ contents: Buffer.from(contents), executable: false });

/** What of a new project is about the frontend Praxis writes, or is read at a repository's root only. */
const LEFT_OUT = /^(?:frontend|e2e|\.claude|\.github|docs\/agents)\/|^\.npmrc$/;

export async function adjustReference(tree: Tree, state: ExpressWebState): Promise<Tree> {
  const apart = state.layout.install === "apart";
  const alone = await composeServed(validateConfig({ ...state.config, shape: "backend", frontend: undefined }), state);
  // Installed by itself, it has the Dockerfile and the package.json of a backend that is alone.
  const own = [...alone].filter(([file]) => apart && ["Dockerfile", ".dockerignore", "package.json"].includes(file));
  const backend = matchingAsBefore(new Map([...below(tree, `${BACKEND}/`), ...own]), state.matching);
  const reference = new Map([...tree].filter(([file]) => !LEFT_OUT.test(file) && !file.startsWith(`${BACKEND}/`) && !(apart && /^(?:package\.json|pnpm-workspace\.yaml|\.dockerignore)$/.test(file))));
  for (const [file, contents] of backend) reference.set(`${BACKEND}/${file}`, contents);
  reference.set(COMPOSE, text(apart ? composeApart(alone) : withoutFrontend(tree)));
  if (!apart) reference.set("package.json", text(rootManifest(tree)));
  for (const [file, contents] of ciFiles(tree, alone, state)) reference.set(file, contents);
  return reference;
}

const COMPOSE = "docker-compose.yml";
const read = (tree: Tree, file: string) => tree.get(file)!.contents.toString("utf8");

function change(contents: string, pairs: Array<[string | RegExp, string, number?]>): string {
  return pairs.reduce((result, [from, to, times = 1]) => {
    const parts = result.split(from);
    if (parts.length !== times + 1) throw new Error(`The full-stack Express template no longer has this ${times === 1 ? "once" : `${times} times`}: ${String(from)}`);
    return parts.join(to);
  }, contents);
}

/** Compose at the project's root, where every command looks for it, for a backend whose image is built from its folder. */
const composeApart = (alone: Tree): string => change(read(alone, COMPOSE), [["      context: .\n", `      context: ./${BACKEND}\n`, 2], ["      - path: ./.env\n", `      - path: ./${BACKEND}/.env\n`]]);

const withoutFrontend = (tree: Tree): string => change(read(tree, COMPOSE), [[/ {2}frontend:\n(?: {4}.*\n)+/, ""]]);

/** The workspace, without the scripts of the frontend Praxis writes. */
function rootManifest(tree: Tree): string {
  const manifest = JSON.parse(read(tree, "package.json")) as { scripts: Record<string, string> };
  for (const name of ["api:client", "e2e"]) delete manifest.scripts[name];
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** CI for the repository's root: the backend's, which also installs, checks and builds the frontend. */
function ciFiles(tree: Tree, alone: Tree, state: ExpressWebState): Tree {
  const project = state.folder ?? "";
  const manager = String(state.config.packageManager ?? "npm") as Parameters<typeof frozenInstall>[0];
  const [backend, frontend] = [path.posix.join(project, BACKEND), path.posix.join(project, FRONTEND)];
  const workflow = `${REPOSITORY}/${workflowFor(backend)}`;
  if (state.layout.install === "apart") {
    const files = new Map(repositoryFiles(alone, backend, "main"));
    const { build } = state.frontend;
    const install = `      - name: Install the frontend's dependencies\n        working-directory: ${frontend}\n        run: ${frozenInstall(manager)}\n`;
    files.set(workflow, text(change(read(files, workflow), [
      [`    paths: ["${backend}/**", `, `    paths: ["${backend}/**", "${frontend}/**", `, 2],
      ["      - name: Praxis verify\n", `${install}${build ? `      - name: Build the frontend\n        working-directory: ${frontend}\n        run: ${build}\n` : ""}      - name: Praxis verify\n`],
    ])));
    return files;
  }
  const at = (contents: string) => (project ? contents
    .replace(/"backend\/\*\*", "package\.json", "([^"]+)", "pnpm-workspace\.yaml", "\.github\/workflows\/backend\.yml"/g, `"${project}/**", "${workflowFor(backend)}"`)
    .replace(/working-directory: \.$/gm, `working-directory: ${project}`).replace(/working-directory: backend$/gm, `working-directory: ${backend}`) : contents);
  const written = change(at(read(tree, ".github/workflows/backend.yml")), [[/ {2}secrets:\n(?: {4}.*\n|\n)*(?= {2}check:)/, ""]]);
  return new Map([[workflow, text(written)], [`${REPOSITORY}/.github/dependabot.yml`, text(read(tree, ".github/dependabot.yml"))]]);
}
