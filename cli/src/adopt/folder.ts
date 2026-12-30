import path from "node:path";
import type { FeatureStep } from "../cli/feature";
import { praxisVersion } from "../config/record";
import { CONFIG_FILE } from "../lifecycle/project";
import type { Tree } from "../lifecycle/tree";
import { git, Place, Project, readText } from "./repository";
import type { Blocker } from "./stack";

/*
 * A project that is one folder of its repository
 * (docs/superpowers/specs/2026-12-29-adopt-backend-in-a-folder.md): it must
 * build alone, and a few files only the repository's root can hold are left
 * to the agent.
 */

export interface OutsideFile {
  file: string;
  line: number;
  target: string;
}

/**
 * What only a folder of a larger repository can have wrong. `listing` finds
 * the file of a folder above that makes the project part of a workspace with
 * one lockfile; `outside` is what the project uses from beside it.
 */
export function folderBlockers({ top, folder }: Place, outside: readonly OutsideFile[], listing: (directory: string, folder: string) => string | undefined = () => undefined): Blocker[] {
  const blockers: Blocker[] = [];
  const parts = folder.split("/");
  for (let depth = parts.length - 1; depth >= 0; depth -= 1) {
    const above = parts.slice(0, depth).join("/");
    const inner = parts.slice(depth).join("/");
    const at = (file: string) => path.posix.join(above, file);
    if (readText(path.join(top, above, CONFIG_FILE)) !== undefined) {
      blockers.push({ code: "already-praxis", message: `${folder}/ is part of the Praxis project ${above ? `in ${above}/` : "at the repository's root"} (${at(CONFIG_FILE)}).`, fix: "Use praxiflow status there." });
    }
    const workspace = listing(path.join(top, above), inner);
    if (workspace) {
      blockers.push({
        code: "workspace",
        message: `${folder}/ is a member of the workspace in ${at(workspace)}, so its lockfile and node_modules are ${above ? `in ${above}/` : "at the repository's root"}. Its Docker image, its installs in CI and praxiflow verify need them in the folder.`,
        fix: `Take it out of the workspace first, as a change of its own: remove it from ${at(workspace)}, install in ${folder}/ and at the workspace's root, and commit both lockfiles.`,
      });
    }
  }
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

/** CI and hosting files that are there already, and for a project in a folder those outside that name it. */
export async function deploymentFiles({ files, place }: Project): Promise<string[]> {
  return [...files.keys()].filter((file) => /^(\.github\/workflows\/.+|\.gitlab-ci\.yml|\.circleci\/.+|azure-pipelines\.yml|Dockerfile|Procfile|fly\.toml|render\.yaml|railway\.(json|toml)|app\.yaml|vercel\.json|(docker-)?compose(\.[\w-]+)?\.ya?ml)$/.test(file)).sort().concat(place.folder ? await namedOutside(place) : []);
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

/* ------------------------------------------------ the repository's root */

/** The part of the reference folder that is for the repository's root. */
export const REPOSITORY = "for-the-repository-root";
const slug = (folder: string) => folder.replace(/[^A-Za-z0-9]+/g, "-");
/** Where the reference folder has the CI workflow of a project in a folder. */
export const workflowFor = (folder: string) => `.github/workflows/${slug(folder)}.yml`;

/**
 * Praxis's CI workflow and Dependabot settings for a project in a folder.
 * GitHub reads both at the repository's root only, so they are the same files
 * with the folder named. The secret scan is left out: it covers the whole
 * repository, which is not the project's to decide. It fits the ci.yml of the
 * server templates; `stack` is for the error when one of them changes.
 */
export function repositoryFiles(tree: Tree, folder: string, branch: string, stack: string): Tree {
  const text = (file: string) => tree.get(file)!.contents.toString("utf8");
  const change = (contents: string, pairs: Array<[string | RegExp, string]>) => pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The ${stack} template's CI files no longer have this once: ${String(from)}`);
    return result.replace(from, () => to);
  }, contents);
  const workflow = workflowFor(folder);
  const paths = `    paths: ["${folder}/**", "${workflow}"]\n`;
  return new Map([
    [`${REPOSITORY}/${workflow}`, change(text(".github/workflows/ci.yml"), [
      ["name: CI\n", `name: ${slug(folder)}\n`],
      ["    branches: [main]\n  pull_request:\n", `    branches: [${JSON.stringify(branch)}]\n${paths}  pull_request:\n${paths}`],
      ["\nconcurrency:\n  group: ci-", `\n# Every command below runs in the project's folder.\ndefaults:\n  run:\n    working-directory: ${folder}\n\nconcurrency:\n  group: ${slug(folder)}-`],
      [/ {2}secrets:\n(?: {4}.*\n|\n)*(?= {2}check:)/, ""],
      ["          directory: .\n", `          directory: ${folder}\n`],
      ["config_file: .checkov.yaml", `config_file: ${folder}/.checkov.yaml`],
    ])],
    [`${REPOSITORY}/.github/dependabot.yml`, text(".github/dependabot.yml").replace(/(package-ecosystem: (?!github-actions).*\n {4}directory: )\//g, `$1/${folder}`)],
  ].map(([file, contents]) => [file, { contents: Buffer.from(contents), executable: false }]));
}

/** The first patterns of "exclude" that are about CI: the project's own workflows stay its own. */
export function excludedCi(detected: { folder: string | null; deployment: readonly string[] }, foundation: Tree): string[] {
  // Read at the repository's root only, where the project's own go.
  if (detected.folder) return [".github/", ".gitleaks.toml"];
  if (detected.deployment.some((file) => file.startsWith(".github/workflows/"))) return [...foundation.keys()].filter((file) => file.startsWith(".github/workflows/"));
  return [];
}

/**
 * What only the repository's root can hold, for a project in a folder: four
 * files, which the agent changes. `backend` is "an Express backend", `needs`
 * what verify needs in CI: "a PostgreSQL service and DATABASE_URL".
 */
export function repositorySteps(folder: string, { backend, needs }: { backend: string; needs: string }, { reference, detected: { deployment }, foundation }: { reference: string; detected: { deployment: readonly string[] }; foundation: Tree }): FeatureStep[] {
  const up = path.posix.relative(folder, "");
  const has = deployment.filter((file) => file.startsWith(`${up}/.github/workflows/`));
  const workflow = workflowFor(folder);
  return [
    has.length
      ? { file: has.join(", "), do: `Add this step to the job that tests ${folder}/, after its install step. The job needs ${needs}, as in ${path.join(reference, REPOSITORY, workflow)}, which is Praxis's own workflow for this folder: use that instead if the present one does less.`, code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast\n  working-directory: ${folder}` }
      : { file: `${up}/${workflow}`, do: `Copy ${path.join(reference, REPOSITORY, workflow)} here: GitHub reads workflows at the repository's root only. It runs when ${folder}/ changes; take its two "paths" lines out if the check must pass on every pull request.` },
    { file: `${up}/.github/dependabot.yml`, do: `Add the entries for ${folder}/ from ${path.join(reference, REPOSITORY, ".github/dependabot.yml")}, if the repository uses Dependabot.` },
    {
      file: `${up}/AGENTS.md and ${up}/CLAUDE.md`,
      do: "Add this to the ones that exist, so an agent that is opened at the repository's root finds the project. If neither exists, ask the person before you create one.",
      code: `## ${folder}/\n\n\`${folder}/\` is a Praxis project: ${backend} with layers, generators and checks of its own. Read \`${folder}/AGENTS.md\` before you change anything in it, and run its commands in that folder. With the \`praxiflow\` MCP tools, pass \`"project": "${folder}"\`.`,
    },
    { file: `${up}/.mcp.json`, do: "Agents read this file from the folder they are opened in. If people open the repository's root, add these two servers there; ask the person first.", code: foundation.get(".mcp.json")!.contents.toString("utf8").trimEnd() },
  ];
}
