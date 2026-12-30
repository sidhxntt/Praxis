import { praxisVersion } from "../../../config/record";
import type { PackageManager, PraxisConfig } from "../../../config/schema";
import type { Tree } from "../../../lifecycle/tree";
import { frozenInstall } from "../../../verify/commands";
import { REPOSITORY, workflowFor } from "../../folder";
import { ApiShape, composeServed, planFiles } from "../../foundation";
import { localImports } from "../../node";
import type { FoundationPlan } from "../../stack";
import { FUNCTIONS, MIGRATIONS } from "./detect";

/*
 * What stage 2 adds to a Supabase project: the shared code Praxis's functions
 * are written with, which nothing runs yet. No migration: the database stays
 * exactly what it is. No package.json either, because it changes how the
 * project is installed and tested.
 */

const SHARED = `${FUNCTIONS}/_shared/`;
const STAGE_TWO = new Set(["config.ts", "http.ts", "auth.ts", "clients.ts", "observability.ts", "operational_policy.json"].map((file) => `${SHARED}${file}`));
const FOUNDATION_MIGRATION = new RegExp(`^${MIGRATIONS}/\\d+_foundation\\.sql$`);

/** Praxis's example functions, its migration and what works only with that. */
const isLeftOut = (file: string): boolean => FOUNDATION_MIGRATION.test(file)
  || file.startsWith(`${FUNCTIONS}/health/`) || file.startsWith(`${FUNCTIONS}/webhook_example/`)
  || ["rate_limit.ts", "idempotency.ts", "shared_test.ts", "config_test.ts"].some((name) => file === `${SHARED}${name}`)
  || ["supabase/tests/00_foundation_test.sql", "supabase/tests/README.md", "supabase/seed.sql"].includes(file)
  // Its last job deploys to the live project after every push to main.
  || file.startsWith(".github/workflows/");

/** As patterns for praxis.config.json, with the reasons in the steps of stage 3. */
export function proposedExclude({ folder }: { folder: string | null }, foundation: Tree): string[] {
  const files = [...foundation.keys()].filter(isLeftOut);
  const shown = files.map((file) => (/^supabase\/functions\/[^_][^/]*\//.exec(file)?.[0] ?? file));
  return [
    ...new Set(folder ? shown.filter((file) => !file.startsWith(".github/")) : shown),
    // Read at the repository's root only, where the project's own go.
    ...(folder ? [".github/", ".gitleaks.toml"] : []),
    // engine-strict makes an install fail on a machine or host with another npm.
    ".npmrc",
  ];
}

export async function planSupabase(root: string, config: PraxisConfig, shape: ApiShape, templatesRoot?: string): Promise<FoundationPlan> {
  const tree = await composeServed(config, shape, undefined, templatesRoot);
  const { files, later } = planFiles(root, tree, (file) => (isLeftOut(file) || file === "supabase/config.toml" ? null : STAGE_TWO.has(file)), localImports);
  return { tree, files, later, edits: new Map(), dependencies: [], versions: [] };
}

/** The reference folder without what an adopted project must not copy: a migration, its suite and a workflow that deploys. */
export const referenceTree = (tree: Tree): Tree =>
  new Map([...tree].filter(([file]) => !(isLeftOut(file) && (file.startsWith(MIGRATIONS) || file.startsWith("supabase/tests/") || file.startsWith(".github/")))));

/**
 * The CI job of an adopted project. Praxis's own workflow is not the one: it
 * runs supabase db lint and supabase issues on everything, old migrations with
 * it, which praxiflow verify does not, and it deploys.
 */
export function verifyJob(tree: Tree): string {
  const pinned = (JSON.parse(tree.get("package.json")!.contents.toString("utf8")) as { packageManager: string }).packageManager;
  const manager = pinned.split("@")[0] as PackageManager;
  // The runner has npm, and Corepack for the version package.json names of these two.
  const setup = { npm: [], pnpm: ["corepack enable"], yarn: ["corepack enable"], bun: [`npm install --global ${pinned.split("+")[0]}`] }[manager];
  const commands = [...setup, frozenInstall(manager), `npx --yes praxiflow@${praxisVersion()} verify --fast`];
  const workflow = tree.get(".github/workflows/ci.yml")?.contents.toString("utf8") ?? "";
  // With the commits they are pinned to.
  const [checkout, deno] = ["actions/checkout", "denoland/setup-deno"].map((action) => new RegExp(`uses: (${action}@\\S+(?: #[^\\n]*)?)`).exec(workflow)?.[1]);
  const version = /DENO_VERSION: (\S+)/.exec(workflow)?.[1];
  if (!checkout || !deno || !version) throw new Error("The Supabase template's ci.yml no longer sets up the repository and Deno.");
  return `  praxis:\n    runs-on: ubuntu-latest\n    timeout-minutes: 25\n    steps:\n      - uses: ${checkout}\n        with:\n          persist-credentials: false\n      - uses: ${deno}\n        with:\n          deno-version: ${version}\n${commands.map((command) => `      - run: ${command}\n`).join("")}`;
}

/** For a project in a folder: the workflow and the Dependabot settings its repository's root needs, in the reference folder. */
export function repositoryTree(tree: Tree, folder: string, branch: string): Tree {
  const workflow = workflowFor(folder);
  const paths = `    paths: ["${folder}/**", "${workflow}"]\n`;
  const name = workflow.replace(/^.*\/|\.yml$/g, "");
  return new Map([
    [`${REPOSITORY}/${workflow}`, `name: ${name}\n\non:\n  push:\n    branches: [${JSON.stringify(branch)}]\n${paths}  pull_request:\n${paths}\npermissions:\n  contents: read\n\n# Every command below runs in the project's folder.\ndefaults:\n  run:\n    working-directory: ${folder}\n\njobs:\n${verifyJob(tree)}`],
    [`${REPOSITORY}/.github/dependabot.yml`, tree.get(".github/dependabot.yml")!.contents.toString("utf8").replace(/(package-ecosystem: (?!github-actions).*\n {4}directory: )\//g, `$1/${folder}`)],
  ].map(([file, contents]) => [file, { contents: Buffer.from(contents), executable: false }]));
}
