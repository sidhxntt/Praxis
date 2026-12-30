import { UsageError } from "../../../cli/terminal";
import type { PraxisConfigV4 } from "../../../config/schema";
import { generateFunction } from "../../../generators/function";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import { excludedCi, REPOSITORY, workflowFor } from "../../folder";
import type { AdoptStack, Decision } from "../../stack";
import { anchorFindings, changedScripts, generateAll, inspectConvex, movedLogic, runConvex } from "./checks";
import { claimsConvex, ConvexDetected, convexFolders, detectConvex, FOUNDATION_TABLES } from "./detect";
import { ConvexPlan, forAdoption, planConvex } from "./foundation";
import { beginConvex, checkConvexState, convexState, ConvexState } from "./state";
import { behaviourSteps, finishedSteps, foundationSteps, handoverSteps, moveSteps } from "./steps";

/*
 * Convex. What decides the rest: a function's path is its file, so the files
 * with functions stay and only what the functions do moves (steps.ts,
 * foundation/adopted.ts), and what a backend offers is asked of a local
 * backend instead of read from the code (backend.ts, contract.ts).
 */

function acceptConfig(config: PraxisConfigV4, file: string, detected: ConvexDetected): void {
  const { shape, backend } = config;
  if (shape !== "backend" || backend?.architecture !== "serverless" || backend.platform !== "convex") {
    throw new UsageError(`${file} does not describe a Convex backend on its own, which is what this project is adopted as: shape "backend", backend.platform "convex". A frontend beside it stays as it is.`);
  }
  if (backend.auth.provider !== "platform" || backend.capabilities.resolved.length) {
    throw new UsageError(`${file} adds sign-in or capabilities. An adoption adds neither: the project keeps its own sign-in. Use auth.provider "platform", and request nothing.`);
  }
  if (config.packageManager !== detected.packageManager) throw new UsageError(`${file} says ${config.packageManager}, but the project's lockfile is ${detected.packageManager}'s.`);
}

/** What the project does without by default, because it has its own or because it would change more than its architecture. */
export const proposedExclude = (detected: Pick<ConvexDetected, "folder" | "deployment" | "authConfig" | "vitestConfig">, foundation: Tree): string[] => [
  // The example a new project comes with.
  "convex/notes/",
  // Without a login provider there is nothing to configure; Praxis's would need variables the deployment does not have.
  ...(detected.authConfig === "convex/auth.config.ts" ? [] : ["convex/auth.config.ts"]),
  ...(detected.vitestConfig && detected.vitestConfig !== "vitest.config.mts" ? ["vitest.config.mts"] : []),
  ...excludedCi(detected, foundation),
  // engine-strict makes an install fail on a machine or host with another npm.
  ".npmrc",
];

/** Praxis's CI workflow and Dependabot settings for a project in a folder: GitHub reads both at the repository's root only. */
export function repositoryFiles(tree: Tree, folder: string, branch: string): Tree {
  const text = (file: string) => tree.get(file)!.contents.toString("utf8");
  const workflow = workflowFor(folder);
  const name = workflow.slice(workflow.lastIndexOf("/") + 1, -".yml".length);
  const paths = `    paths: ["${folder}/**", "${workflow}"]\n`;
  const pairs: Array<[string | RegExp, string]> = [
    ["name: CI\n", `name: ${name}\n`],
    ["    branches: [main]\n  pull_request:\n", `    branches: [${JSON.stringify(branch)}]\n${paths}  pull_request:\n${paths}`],
    ["\nconcurrency:\n  group: ci-", `\n# Every command below runs in the project's folder.\ndefaults:\n  run:\n    working-directory: ${folder}\n\nconcurrency:\n  group: ${name}-`],
    // It covers the whole repository, which is not the project's to decide.
    [/ {6}- name: Gitleaks\n[\s\S]*?GITHUB_TOKEN: .*\n/, ""],
    // Nor is how the repository is deployed.
    [/\n {2}deploy:\n {4}name: Deploy to production\n[\s\S]*$/, ""],
  ];
  const contents = pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The Convex template's ci.yml no longer has this once: ${String(from)}`);
    return result.replace(from, () => to);
  }, text(".github/workflows/ci.yml"));
  return new Map([
    [`${REPOSITORY}/${workflow}`, contents],
    [`${REPOSITORY}/.github/dependabot.yml`, text(".github/dependabot.yml").replace(/(package-ecosystem: (?!github-actions).*\n {4}directory: )\//g, `$1/${folder}`)],
  ].map(([file, value]) => [file, { contents: Buffer.from(value), executable: false }]));
}

/** What signs a caller in for the old functions: the project's own builders, as the code calls them. */
const ownBuilders = ({ adopted }: Pick<ConvexState, "adopted">): string[] =>
  [...new Set(Object.values(adopted?.functions ?? {}).flatMap((names) => Object.values(names)))].filter((name) => /^[\w$]+$/.test(name) && !/^(internal)?(query|mutation|action|httpAction)$/i.test(name)).sort();

/** New functions know a caller by the token alone, which can be another idea of who somebody is than the old ones have. */
export function signInDecision(state: Pick<ConvexState, "adopted">): string {
  const own = ownBuilders(state);
  return `A function that \`praxiflow add\` writes signs its caller in with \`requireUser\` (\`convex/_shared/auth.ts\`). That reads the caller's token and nothing else, and takes the token's \`tokenIdentifier\`, which is its issuer and its subject, for the owner of a row. The project's own sign-in${own.length ? ` (${own.map((name) => `\`${name}\``).join(", ")})` : ""} may ask for more, such as a session that has not ended, and may store another id for the same person. Decide how the two are to agree before the first such function is released.`;
}

/** What a new Convex project has and an adopted one keeps as it was. */
export const KEPT: Decision["kept"] = {
  text: "A new Praxis project has the following. Adoption changes no behaviour, so the functions that were there do not have what they lacked before; ESLint's list (`eslint-suppressions.json`) and `praxiflow doctor --architecture` name those made with Convex's own `query`, `mutation` and `action`; neither looks at one made with a builder of the project. Correct this list, then decide on each one as a change of its own:",
  items: [
    "A validator for the arguments and for the result of every function",
    "A `// @praxis:auth` comment above every public function and route that says who may call it, and `requireUser` as its first call; the project's own sign-in and builders stay",
    "Reads through an index with a limit, instead of `.collect()` and `.filter()`",
    "Rate limits by caller, and idempotency keys for requests that are sent twice (`convex/_shared/`)",
    "The error envelope of `convex/_shared/errors.ts`; the old functions throw what they threw",
    "One log line for each outcome (`convex/_shared/observability.ts`)",
  ],
};

export const CONVEX: AdoptStack<ConvexDetected, ConvexState, ConvexPlan> = {
  claims: claimsConvex,
  folders: convexFolders,
  detect: detectConvex,
  // From stage 2 on the two tables are the ones Praxis's own files use.
  caused: (stage) => (stage === "behaviour" ? [] : ["foundation-tables"]),

  propose: (detected) => ({
    schemaVersion: 4,
    name: detected.name,
    // A frontend stays as it is, so the project is a backend to Praxis.
    shape: "backend",
    backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } },
    packageManager: detected.packageManager,
  }),
  accept: acceptConfig,

  state: convexState,
  begin: beginConvex,
  checkState: checkConvexState,

  plan: (root, config, _detected, state, templatesRoot) => planConvex(root, config, state, templatesRoot),
  exclude: proposedExclude,

  // The template has no formatter; the project's own linter is in the steps.
  formatter: null,
  inspect: inspectConvex,
  // Convex has no migrations: the schema itself is compared, in run.
  frozen: () => [],
  run: runConvex,
  compare: movedLogic,
  unconfigured: ["static.format", "tests.integration"],
  anchors: anchorFindings,
  generate: generateAll,

  reference: {
    adjust: forAdoption,
    repository: repositoryFiles,
    async example(folder) {
      await generateResource("examples", { cwd: folder, fields: "title:string" });
      await generateFunction("examples", "count", { cwd: folder, auth: "user", kind: "query" });
    },
  },
  commands: changedScripts,
  decision: (state) => ({
    context: "This backend was not generated by Praxis. It was moved to the Praxis architecture in place",
    decisions: [
      "What the functions do is in the features of ARCHITECTURE.md, each with one `handler.ts` that uses the database. The files that were there still register the functions, because a function's path is its file and clients call it by that path; `praxis.architecture.json` lists them under \"adopted\". New functions go in the feature folders.",
      "Every function, public and internal, has the path, the builder and the validators it had. The schema, its indexes, the HTTP routes and the scheduled jobs are what they were. `test/behaviour` was written against the old code and passes unchanged on the new.",
      `Praxis's rate limiter and idempotency store were added for new functions: the tables ${FOUNDATION_TABLES.map((name) => `\`${name}\``).join(" and ")}, two hourly jobs that clean them, and the optional variables \`RATE_LIMIT_SECRET\` and \`CORS_ALLOWED_ORIGINS\`. \`GET /health\` is new.`,
      signInDecision(state),
      "The frontend was not moved, and Praxis does not check it. Subscriptions were not tested: only what a function answers when it is called.",
      ...(state.unchecked?.length ? [`These public functions take any arguments, because they declare none: ${state.unchecked.map((name) => `\`${name}\``).join(", ")}. They were like that before.`] : []),
      ...(state.merged?.length ? [`These came from other branches while the adoption went on: ${state.merged.map((name) => `\`${name}\``).join(", ")}.`] : []),
    ],
    compared: "the fields and types of the old code's answers",
    kept: KEPT,
  }),

  steps: {
    behaviour: behaviourSteps,
    foundation: foundationSteps,
    move: moveSteps,
    handover: handoverSteps,
    finished: finishedSteps,
  },
};
