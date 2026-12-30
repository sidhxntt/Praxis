import type { PraxisConfigV4 } from "../../../config/schema";
import { UsageError } from "../../../cli/terminal";
import { generateEndpoint } from "../../../generators/endpoint";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import { excludedCi, repositoryFiles } from "../../folder";
import { changedFiles } from "../../repository";
import { checkEnvironment, withServer } from "../../server";
import type { AdoptStack } from "../../stack";
import { anchorFindings, changedStarts, failedTests, generateAll, inspectGin, movedLogic, runGin, withoutEdits } from "./checks";
import { claimsGin, detectGin, GinDetected, ginFolders } from "./detect";
import { GinPlan, isPraxisMigration, ownTree, planFoundation } from "./foundation";
import { newGinState, ginState, GinState } from "./state";
import { behaviourSteps, finishedSteps, foundationSteps, handoverSteps, moveSteps } from "./steps";

/*
 * Gin: a Go backend with pgx on PostgreSQL. What it does its own way: the
 * project keeps its module path and its migration tool (../../../lifecycle/goProject.ts),
 * the schema is recorded with the answers and compared (schema.ts), and the
 * settings of the HTTP server and of Gin's engine are compared too (settings.ts).
 */

/** A configuration file for the adoption. It may name the project; what it adds comes after the adoption, with praxiflow add. */
function acceptConfig({ shape, backend }: PraxisConfigV4, file: string): void {
  if (shape !== "backend" || backend?.architecture !== "server" || backend.stack !== "gin") {
    throw new UsageError(`${file} does not describe a Gin backend, which is what this project is: shape "backend", backend.stack "gin".`);
  }
  if (backend.auth.provider !== "none" || backend.capabilities.resolved.length || backend.infrastructure.kubernetes || backend.infrastructure.terraform || backend.deployment.length) {
    throw new UsageError(`${file} adds sign-in, capabilities, infrastructure or deployment files. Adopt the project as it is first (auth.provider "none" and nothing requested), then add them with praxiflow add.`);
  }
}

/** The reference: this project's module path, tool and settings, without a second copy of the migration it has already. */
function adjust(tree: Tree, state: GinState): Tree {
  return new Map([...ownTree(tree, state, [])].filter(([file]) => !isPraxisMigration(file)));
}

/** One generated module, as the example of how a feature is laid out. */
async function exampleModule(folder: string): Promise<void> {
  await generateResource("examples", { cwd: folder, fields: "title:string" });
  await generateEndpoint("examples", "GET", "/examples/count", { cwd: folder });
}

export const KEPT = {
  text: "A new Praxis project has the following. Adoption changes no behaviour, so this API does not have what it lacked before. Correct this list, then decide on each one as a change of its own:",
  items: [
    "Rate limits, a global one and a stricter one for sign-in (`internal/http/limits.go`, `Without.RateLimits` in `cmd/api/main.go`)",
    "Security headers (`internal/http/security.go`, `Without.SecurityHeaders`)",
    "An allow-list of CORS origins (`internal/http/security.go`, `CORS_ORIGIN`, `Without.CORS`)",
    "A body limit set by `HTTP_BODY_LIMIT_BYTES` (`internal/http/limits.go`, `Without.BodyLimit`)",
    "Timeouts of the HTTP server from `HTTP_REQUEST_TIMEOUT_MS`, `HTTP_HEADERS_TIMEOUT_MS` and `HTTP_KEEP_ALIVE_TIMEOUT_MS` (`internal/http/server.go`)",
    "The header `X-Request-ID` on every answer (`internal/http/middleware.go`, `Without.RequestIDHeader`)",
    "Answers that are stored and sent again for a repeated `Idempotency-Key` (`internal/http/idempotency.go`, `Idempotency` in `cmd/api/main.go`). The store answers before a handler runs. Turn it on only when what checks the session stands before it and sets `httpx.PrincipalKey`; until then a stored answer would go to whoever sends the same request",
    "A limit of 5 seconds for a statement, 5 seconds to connect and 10 connections (`DATABASE_STATEMENT_TIMEOUT_MS`, `DATABASE_CONNECT_TIMEOUT_MS`, `DATABASE_POOL_MAX`): each counts here only when it is set",
    "The error envelope of `internal/http/errors.go` on the routes that were there before; new modules use it",
  ],
};

export const GIN: AdoptStack<GinDetected, GinState, GinPlan> = {
  claims: claimsGin,
  folders: ginFolders,
  detect: detectGin,
  // From stage 2 on those tables are the ones Praxis's own migration creates; in stage 3 the folder of the migrations moves, and a check says what is left.
  caused: (stage) => (stage === "behaviour" ? [] : stage === "foundation" ? ["idempotency-table"] : ["idempotency-table", "migration-folders"]),

  propose: (detected) => ({
    schemaVersion: 4,
    name: detected.name,
    shape: "backend",
    // The project's own sign-in stays its own code: "none" adds no Praxis module for it.
    backend: { architecture: "server", stack: "gin", auth: { provider: "none" } },
  }),
  accept: acceptConfig,

  state: ginState,
  begin: newGinState,
  checkState: checkEnvironment,

  plan: planFoundation,
  // Praxis's README has places capabilities write to; the project's own has none.
  exclude: (detected, foundation) => [...excludedCi(detected, foundation), ...(detected.readme ? ["/README.md"] : [])],

  formatter: null,
  inspect: inspectGin,
  frozen: (root, state) => changedFiles(root, state.startCommit, [`${state.migrationFolder}/`], true),
  run: (job, then) => withServer(job, job.plan.postgresImage, async (shared) => {
    // lib/pq, which golang-migrate and many Go programs use, panics when this is set at all. Nothing here names a service.
    const sandbox = { ...shared, env: (...given: Parameters<typeof shared.env>) => { const { PGSERVICEFILE: _, ...rest } = shared.env(...given); return rest; }, run: async (...given: Parameters<typeof shared.run>) => failedTests(await shared.run(...given)) };
    const outcome = await runGin(sandbox, job);
    return outcome.findings.length ? outcome : { ...outcome, findings: withoutEdits(await then(sandbox.copy)) };
  }, { query: "?sslmode=disable" }),
  compare: movedLogic,
  anchors: anchorFindings,
  generate: generateAll,

  reference: { adjust, repository: (tree, folder, branch) => repositoryFiles(tree, folder, branch, "Gin"), example: exampleModule },
  commands: changedStarts,
  decision: (state) => ({
    context: "This API was not generated by Praxis. It was moved to the Praxis architecture in place",
    decisions: [
      "The code is in the layers of ARCHITECTURE.md. The URLs, the answers, the environment variables and the database tables are what they were; `test/behaviour` was written against the old code and passes unchanged on the new.",
      `The API stays under ${state.apiPrefix || "the root"}, and the Go module stays \`${state.module}\`.`,
      `The migrations stay ${state.migrationTool.name}'s, with its table \`${state.migrationTool.table ?? (state.migrationTool.name === "goose" ? "goose_db_version" : "schema_migrations")}\`, so a live database goes on from where it is. They are in \`db/migrations\` now, unchanged; \`cmd/migrate\` applies them${state.migratesAtStart ? ", and the API still does as it starts" : ""}, and \`praxiflow add\` writes new ones in the same format.`,
      `New beside what was there: \`${state.apiPrefix}/health/live\`, \`/ready\` and \`/startup\` answer; the API stops when it cannot reach the database as it starts; the lines the server logs as it starts and stops are Praxis's, and its log lines have \`service\`.`,
    ],
    compared: "the fields, types and headers of the old code's answers, and the schema its migrations make,",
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
