import type { PraxisConfigV4 } from "../../../config/schema";
import { UsageError } from "../../../cli/terminal";
import { generateEndpoint } from "../../../generators/endpoint";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import { excludedCi, repositoryFiles } from "../../folder";
import { changedFiles } from "../../repository";
import type { AdoptStack } from "../../stack";
import { anchorFindings, changedHosting, generateAll, inspectDjango, movedLogic, runDjango } from "./checks";
import { claimsDjango, detectDjango, DjangoDetected, djangoFolders } from "./detect";
import { DjangoPlan, planFoundation, withoutStartCheck } from "./foundation";
import { beginDjango, checkDjangoState, DjangoState, djangoState } from "./state";
import { behaviourSteps, finishedSteps, foundationSteps, handoverSteps, moveSteps } from "./steps";

/* Django with Django REST framework on PostgreSQL, installed with uv or PDM. */

/** A configuration file for the adoption. It may name the project; what it adds comes after the adoption, with praxiflow add. */
function acceptConfig({ shape, backend }: PraxisConfigV4, file: string): void {
  if (shape !== "backend" || backend?.architecture !== "server" || backend.stack !== "django") {
    throw new UsageError(`${file} does not describe a Django backend, which is what this project is: shape "backend", backend.stack "django".`);
  }
  if (backend.auth.provider !== "none" || backend.capabilities.resolved.length || backend.infrastructure.kubernetes || backend.infrastructure.terraform || backend.deployment.length) {
    throw new UsageError(`${file} adds sign-in, capabilities, infrastructure or deployment files. Adopt the project as it is first (auth.provider "none" and nothing requested), then add them with praxiflow add.`);
  }
}

/** Every migration of the project's apps, wherever they move. */
const MIGRATIONS = [":(glob)**/migrations/*.py"];

/** One generated module, as the example of how a feature is laid out. */
export async function exampleModule(folder: string): Promise<void> {
  // Formatting it and the API's document need the project's packages, and are not what the example is for.
  const python = { format: async () => undefined, schema: async () => undefined };
  await generateResource("examples", { cwd: folder, fields: "title:string", python });
  await generateEndpoint("examples", "GET", "/examples/count", { cwd: folder, python });
}

/** What a new Django project has and an adopted one keeps as it was. */
export const KEPT = {
  text: "A new Praxis project has the following. Adoption changes no behaviour, so this API does not have what it lacked before. Correct this list, then decide on each one as a change of its own:",
  items: [
    "Rate limits, a global one and a stricter one for sign-in (`core.http.middleware.RateLimitMiddleware`)",
    "A content security policy and a resource policy (`core.http.middleware.SecurityHeadersMiddleware`), and the security settings of `config/settings/base.py` and `production.py`",
    "An allow-list of CORS origins (`corsheaders`, `CORS_ORIGIN`)",
    "A body limit set by `HTTP_BODY_LIMIT_BYTES` (`core.http.middleware.BodyLimitMiddleware`)",
    "Request IDs, the access log in JSON, and safe retries with `Idempotency-Key` (`core.http.middleware`)",
    "A pool of connections and a time limit for every statement (`core/platform/database.py`)",
    "A start that fails while PostgreSQL is away (the `Database` adapter in `config/runtime.py`); readiness says whether the database answers",
    "Addresses that match exactly, without a slash at the end (`APPEND_SLASH`)",
    "The error envelope of `core/http/errors.py` on the routes that were there before; new modules use it",
  ],
};

export const DJANGO: AdoptStack<DjangoDetected, DjangoState, DjangoPlan> = {
  claims: claimsDjango,
  folders: djangoFolders,
  detect: detectDjango,
  // From stage 2 on that app, and its table, are Praxis's own.
  caused: (stage) => (stage === "behaviour" ? [] : ["idempotency-table", "core-app"]),

  propose: (detected) => ({
    schemaVersion: 4,
    name: detected.name,
    shape: "backend",
    // The project's own sign-in stays its own code: "none" adds no Praxis module for it.
    backend: { architecture: "server", stack: "django", auth: { provider: "none" } },
  }),
  accept: acceptConfig,

  state: djangoState,
  begin: beginDjango,
  checkState: checkDjangoState,

  plan: planFoundation,
  // What Praxis writes in a README is about a new project.
  exclude: (detected, foundation: Tree) => [...excludedCi(detected, foundation), ...(detected.readme ? ["/README.md"] : [])],

  // ruff does not touch the behaviour tests, which are .mjs.
  formatter: null,
  inspect: inspectDjango,
  frozen: (root, state) => changedFiles(root, state.startCommit, MIGRATIONS, true),
  run: runDjango,
  compare: movedLogic,
  anchors: anchorFindings,
  generate: generateAll,

  reference: { adjust: withoutStartCheck, repository: (tree, folder, branch) => repositoryFiles(tree, folder, branch, "Django"), example: exampleModule },
  commands: changedHosting,
  decision: (state) => ({
    context: "This API was not generated by Praxis. It was moved to the Praxis architecture in place",
    decisions: [
      "The code is in the layers of ARCHITECTURE.md. The URLs, the answers, the environment variables, the database tables and the recorded migrations are what they were; `test/behaviour` was written against the old code and passes unchanged on the new.",
      `The API stays under ${state.apiPrefix || "the root"}, and the project stays with ${state.pythonTool}.`,
      ...(state.legacyModules.length ? [`These files stay at their old place and only import from the new one, because an applied migration, the host's start command or \`DJANGO_SETTINGS_MODULE\` names them: ${state.legacyModules.map((file) => `\`${file}\``).join(", ")}.`] : []),
      ...state.settingsChanged.map(({ name, reason }) => `The setting \`${name}\` changed: ${reason}`),
    ],
    compared: "the fields, types and headers of the old code's answers, its tables, URL patterns and settings",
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
