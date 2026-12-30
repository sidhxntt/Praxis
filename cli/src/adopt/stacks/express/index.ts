import path from "node:path";
import type { PraxisConfigV4 } from "../../../config/schema";
import { UsageError } from "../../../cli/terminal";
import { generateEndpoint } from "../../../generators/endpoint";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import { excludedCi, repositoryFiles as filesForRepository } from "../../folder";
import { changedCommands } from "../../node";
import { changedFiles } from "../../repository";
import { checkEnvironment, newState, runServer, serverState, ServerState, withServer } from "../../server";
import type { AdoptStack } from "../../stack";
import { anchorFindings, expressCommands, generateAll, inspectExpress, movedLogic } from "./checks";
import { claimsExpress, detectExpress, ExpressDetected, expressFolders } from "./detect";
import { ExpressPlan, MIGRATION, planFoundation } from "./foundation";
import { behaviourSteps, finishedSteps, foundationSteps, handoverSteps, moveSteps } from "./steps";

/*
 * Express: the first stack, and the one the interface was made from
 * (../../stack.ts). Its functions are exported one by one, so that Express
 * with a frontend can use them for its backend.
 */

/** A configuration file for the adoption. It may name the project; what it adds comes after the adoption, with praxiflow add. */
function acceptConfig(configV4: PraxisConfigV4, file: string, detected: ExpressDetected): void {
  const { shape, backend } = configV4;
  if (shape !== "backend" || backend?.architecture !== "server" || backend.stack !== "express") {
    throw new UsageError(`${file} does not describe an Express backend, which is what this release adopts: shape "backend", backend.stack "express".`);
  }
  if (backend.auth.provider !== "none" || backend.capabilities.resolved.length || backend.infrastructure.kubernetes || backend.infrastructure.terraform || backend.deployment.length) {
    throw new UsageError(`${file} adds sign-in, capabilities, infrastructure or deployment files. Adopt the project as it is first (auth.provider "none" and nothing requested), then add them with praxiflow add.`);
  }
  if (configV4.packageManager !== detected.packageManager) throw new UsageError(`${file} says ${configV4.packageManager}, but the project's lockfile is ${detected.packageManager}'s.`);
}

/** What the project does without by default, because it has its own or because it would change more than its architecture. */
export const proposedExclude = (detected: Pick<ExpressDetected, "folder" | "deployment">, foundation: Tree): string[] => [
  ...[...foundation.keys()].filter((file) => MIGRATION.test(file)).map((file) => `${path.posix.dirname(file)}/`),
  ...excludedCi(detected, foundation),
  // engine-strict makes an install fail on a machine or host with another npm.
  ".npmrc",
];

export const repositoryFiles = (tree: Tree, folder: string, branch: string): Tree => filesForRepository(tree, folder, branch, "Express");

/** The reference matches paths as the old application did: Praxis's own matches them exactly, and Express does not. */
export function matchingAsBefore(tree: Tree, matching: ServerState["matching"]): Tree {
  const [slash, letters] = [matching?.trailingSlash === "same", matching?.letterCase === "same"];
  if (!slash && !letters) return tree;
  const changed = new Map(tree);
  const change = (file: string, edit: (text: string) => string) => {
    const written = tree.get(file)!;
    changed.set(file, { ...written, contents: Buffer.from(edit(written.contents.toString("utf8"))) });
  };
  const options = [...(slash ? [] : ["strict: true"]), ...(letters ? [] : ["caseSensitive: true"])].join(", ");
  change("src/http/router.ts", (text) => text.replace("Router({ strict: true, caseSensitive: true })", options ? `Router({ ${options} })` : "Router()"));
  change("src/app.ts", (text) => {
    const kept = [...(slash ? [] : ['  app.set("strict routing", true);\n']), ...(letters ? [] : ['  app.set("case sensitive routing", true);\n'])].join("");
    return text.replace(/ {2}\/\/ [^\n]*paths match exactly[^\n]*\n(?: {2}app\.set\("(?:strict|case sensitive) routing", true\);\n)+/, () => kept);
  });
  return changed;
}

/** One generated module, as the example of how a feature is laid out. */
export async function exampleModule(folder: string): Promise<void> {
  // Its SQL needs the project's Prisma, and is not what the example is for.
  const prisma = { diff: async () => "", generate: async () => undefined };
  await generateResource("examples", { cwd: folder, fields: "title:string", prisma });
  await generateEndpoint("examples", "GET", "/examples/count", { cwd: folder });
}

/** What a new Express project has and an adopted one keeps as it was. */
export const KEPT = {
  text: "A new Praxis project has the following. Adoption changes no behaviour, so this API does not have what it lacked before. Correct this list, then decide on each one as a change of its own:",
  items: [
    "Rate limits, a global one and a stricter one for sign-in (`src/http/middleware/rate-limit.ts`)",
    "Security headers (`src/http/middleware/security-headers.ts`)",
    "An allow-list of CORS origins (`src/http/middleware/cors.ts`, `CORS_ORIGIN`)",
    "A body limit set by `HTTP_BODY_LIMIT_BYTES` (`src/http/middleware/body-limit.ts`)",
    "The error envelope of `src/http/errors.ts` on the routes that were there before; new modules use it",
  ],
};

export const EXPRESS: AdoptStack<ExpressDetected, ServerState, ExpressPlan> = {
  claims: claimsExpress,
  folders: expressFolders,
  detect: detectExpress,
  // From stage 2 on that table is the one Praxis's own migration creates.
  caused: (stage) => (stage === "behaviour" ? [] : ["idempotency-table"]),

  propose: (detected) => ({
    schemaVersion: 4,
    name: detected.name,
    shape: "backend",
    // The project's own sign-in stays its own code: "none" adds no Praxis module for it.
    backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    packageManager: detected.packageManager,
  }),
  accept: acceptConfig,

  state: serverState,
  begin: newState,
  checkState: checkEnvironment,

  plan: planFoundation,
  exclude: proposedExclude,

  formatter: { rule: "prettier/unformatted", ignore: ".prettierignore" },
  inspect: inspectExpress,
  frozen: (root, state) => changedFiles(root, state.startCommit, ["prisma/migrations"]),
  run: (job, then) => withServer(job, job.plan.postgresImage, async (sandbox) => {
    const outcome = await runServer(sandbox, job, expressCommands(sandbox, job.state, job.detected.packageManager));
    return outcome.findings.length ? outcome : { ...outcome, findings: await then(sandbox.copy) };
  }),
  compare: movedLogic,
  anchors: anchorFindings,
  generate: generateAll,

  reference: { adjust: (tree, state) => matchingAsBefore(tree, state.matching), repository: repositoryFiles, example: exampleModule },
  commands: changedCommands,
  decision: (state) => ({
    context: "This API was not generated by Praxis. It was moved to the Praxis architecture in place",
    decisions: [
      "The code is in the layers of ARCHITECTURE.md. The URLs, the answers, the environment variables and the database tables are what they were; `test/behaviour` was written against the old code and passes unchanged on the new.",
      `The API stays under ${state.apiPrefix || "the root"}.`,
    ],
    compared: "the fields, types and headers of the old code's answers",
    kept: KEPT,
  }),

  steps: {
    behaviour: behaviourSteps,
    foundation: (state, plan, detected) => foundationSteps(state, plan, detected.packageManager),
    move: moveSteps,
    handover: handoverSteps,
    finished: finishedSteps,
  },
};
