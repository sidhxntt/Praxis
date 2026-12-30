import path from "node:path";
import type { FeatureStep } from "../../../cli/feature";
import { praxisVersion } from "../../../config/record";
import { FEATURE_NAME, RESERVED_FEATURES } from "../../../generators/names";
import { BEHAVIOUR } from "../../behaviour";
import { repositorySteps } from "../../folder";
import type { LogicReport } from "../../logic";
import { featuresByPath } from "../../server";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, HandoverPlace } from "../../stack";
import { EXAMPLE_TEST, finishSteps, folderStep, outsideStep, recordSteps, ruleStep, tellSteps, waitingStep } from "../../steps";
import { MIGRATIONS } from "./checks";
import type { GinDetected } from "./detect";
import { GinPlan, sharedVariables, toolModule } from "./foundation";
import type { GinState } from "./state";

/* What the agent of a Gin project does, stage by stage. */

export function behaviourSteps(state: GinState): FeatureStep[] {
  const { app, migrationTool, migrationFolder, migratesAtStart } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...folderStep(state),
    { file: ADOPTION_FILE, do: `Complete the list of routes. These ${state.routes.length} were found by reading the code; add every one that is registered another way. A handler for every other path (NoRoute, a web client) is two entries, GET /*path and GET /. Then show the person the whole list and ask whether anything is missing.` },
    { file: ADOPTION_FILE, do: `Check "app": it builds with ${app.build ?? "no build command"}, starts with ${app.start}, listens on ${app.portVariable ? `the port in ${app.portVariable}` : `port ${app.port}`} and is tested with ${app.test ?? "no command"}. Give app.build the build tags the tests need, such as a sign-in for tests: a release without them must keep behaving as it does.${empty.length ? ` Give a test value under "environment" to the variables it needs: ${empty.join(", ")}. Never a real secret: the file is committed.` : ""} The project's own tests get an empty PostgreSQL whose user may create more databases, such as one per test. No other service runs: for tests that need one (file storage, Redis, another API), start it or a stand-in yourself and give its address here, or leave them out by name (go test -skip) and list those names under "testsLeftOut"; they go in the decision record.` },
    { file: ADOPTION_FILE, do: `The migrations in ${migrationFolder} are ${migrationTool.name}'s${migrationTool.table ? `, recorded in the table ${migrationTool.table}` : ""}, and ${migratesAtStart ? "the application applies them as it starts" : "something else than the application applies them"}. Correct "migratesAtStart" if that is wrong. The project keeps the tool and its table.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: "Write tests of what the application does today, over HTTP, for every route: the status, the body, the headers that matter, signing in as each kind of user, what each may not see, and the errors, even where that looks wrong. Use Node's own test runner and send every request to BASE_URL. Import nothing from the project: its files move later and the tests must not change. The database is empty at first; create what a test needs through the API. Files run one after another. The tests run twice, each time on an empty database, and adopt records the shape of every answer they get: fields, types, content type and headers, never values. It also records the schema the migrations make. The later stages compare both, so make each route give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order.",
      code: EXAMPLE_TEST,
    },
    { do: "Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, starts a PostgreSQL of its own in Docker, and runs the tests against the old code there." },
  ];
}

export function foundationSteps(state: GinState, plan: GinPlan): FeatureStep[] {
  const steps: FeatureStep[] = [];
  steps.push({ file: "go.mod, go.sum", do: `${plan.dependencies.length ? `These modules were added: ${plan.dependencies.join(", ")}. ` : ""}Run go mod tidy and commit both files. No version the project had may go up a major version.` });
  steps.push(...waitingStep(plan));
  const own = plan.later.filter((item) => item.reason.startsWith("the project has a package"));
  if (own.length) steps.push({ do: `Leave these for stage 3 too; the project has a package of its own in that folder: ${[...new Set(own.map((item) => path.posix.dirname(item.path)))].join(", ")}.` });
  steps.push({ do: `Change nothing the application runs: nothing uses the new files yet, but for the new migration in ${state.migrationFolder}, which adds two tables that ${state.migrationTool.name} will create with the next deployment. Run go build ./... and the project's tests, commit everything, then run praxiflow adopt --next.` });
  return steps;
}

export function moveSteps(state: GinState, reference: string, detected?: Pick<GinDetected, "deployment" | "commands" | "outside">): FeatureStep[] {
  const { apiPrefix, app, migrationTool, migrationFolder, migratesAtStart, databaseVariable, settings } = state;
  const taken = sharedVariables(state.environment);
  const outside = state.routes.filter((route) => apiPrefix && !route.path.startsWith(`${apiPrefix}/`)).map((route) => `${route.method} ${route.path}`);
  const entry = app.entry ?? "the old entry file";
  return [
    ruleStep(),
    { file: reference, do: `This folder has what Praxis writes for a new project with this configuration, with this project's module path, its migration tool, and today's timeouts and path rules; nothing in it belongs to the project. Its pool, its configuration and its cmd/api are written so that nothing changes for this API: copy them as they are and add the application's own. Read AGENTS.md and ARCHITECTURE.md there first. internal/modules/examples is a generated module: the shape every feature takes, with the @praxis: comments and the names the generators use.` },
    { file: "internal/modules/<feature>/", do: `Move one feature at a time, and commit each: module.go with Register(api *gin.RouterGroup, service *Service, ...), handler.go (HTTP only), service.go (rules), repository.go (the only file that uses the database), dto.go, errors.go and a test beside them with testEngine(t) and call(t, ...). Large files split well: handler_export.go, service_trends.go; queries stay in repository.go. Keep every @praxis: comment of the example. By their paths, the features could be: ${featuresByPath(state)}. Join or split them where the code says otherwise: code that always changes together is one feature. A folder's name is made of lowercase letters, digits and underscores (${FEATURE_NAME.source}); ${[...RESERVED_FEATURES].slice(0, 4).join(", ")} are taken.` },
    { file: "internal/modules/<feature>/module.go, cmd/api/routes.go", do: `Write each path in full below ${apiPrefix || "the root"}, api.GET("/orders/:id", h.get), without a group of the module's own, and mount every module in cmd/api/routes.go with <feature>.Register(api, ...). praxiflow doctor and the generators read them there. Middleware of all routes under ${apiPrefix || "the root"} goes to engine.Group(httpx.APIPrefix, ...); middleware of some, such as a limit, is passed to Register and stands before the handler. Every check a route had must still stand before it, in the same order.${outside.length ? ` Routes outside the prefix (${outside.join(", ")}) go in internal/http, or in a module mounted with Register(engine, ...).` : ""}` },
    { file: "cross-feature code", do: "Praxis has no internal/api, internal/db, internal/services or pkg folders. What talks to another system goes to internal/platform/<adapter>; middleware to internal/http; a service to the module that owns its data, whose exported functions others call; a helper of one module into that module. A module does not reach into another's tables: it calls that module's service, or is given an interface that cmd/api fills. The query stays as it is, in the repository of the module that owns the answer; a query over the tables of several features stays whole, in one of them." },
    { file: "internal/config/", do: `Praxis's config.go and the project's own settings share the package. Keep the project's in a file of its own with its type and its function renamed (Application, LoadApplication), and call both in cmd/api/main.go. config.Load must work with an empty environment, because tests call it that way: a variable that is required today stays required, in the project's own function. No variable may become required, or be refused in production, that was not.${taken.length ? ` Both read ${taken.join(", ")}: the application's meaning stays, so the reference's cmd/api gives config.Load an environment without ${taken.length === 1 ? "it" : "them"} (config.Except). Where Praxis's code needs such a value, such as the level of the log or whether this is production, set it in the Config from the application's own.` : ""} The address of the database comes from ${databaseVariable}, as today. Nothing outside internal/config and cmd reads the environment.` },
    { file: "internal/platform/database/database.go", do: `Give the pool what the old code gave it, which no test sees: ${Object.keys(settings.pool).length ? `it set ${Object.entries(settings.pool).map(([name, value]) => `${name} (${value.replace(/\s+/g, " ")})`).join(", ")}, so do the same there, with the same conditions` : "it set nothing"}. The reference adds no limit of its own: no time limit for a statement, which would also end a long migration, and no other number of connections. adopt compares them.` },
    { file: `${MIGRATIONS}/, db/migrations.go, cmd/migrate/`, do: `${migrationFolder === MIGRATIONS ? "The migrations stay where they are." : `Move the folder as it is: git mv ${migrationFolder}/* ${MIGRATIONS}/, and delete the code that embedded it.`} Change no file in it: ${migrationTool.name}'s table on the live database names them. Copy db/migrations.go, cmd/migrate/main.go and internal/platform/database/migrate.go from the reference: they apply the migrations with ${toolModule(state)} and the same table. When the project gave it options of its own, such as allowing versions out of order, keep them there. ${migratesAtStart ? `The application applies its migrations as it starts today, and the hosting relies on it: call database.Migrate in cmd/api/main.go at the same point.` : "Whatever applies them today, such as a job or a command of the hosting, must find them at the new path: say so to the person."}` },
    { file: "cmd/api/main.go, cmd/api/routes.go, internal/http/", do: `Copy these from the reference and merge the application in. Give httpx.Options the application's own middleware in its old order, gin.Recovery() included, so a panic is answered as today. The reference leaves out Praxis's access log, security headers, CORS rules, rate limits, body limit and X-Request-ID header (httpx.Without in cmd/api/main.go): leave them out, and keep the application's own values and its error format on its own routes; httpx.Fail is for new ones. An unknown path is answered as today: set the application's NoRoute after buildRouter's httpx.New, or none. Praxis's Idempotency store is left out too, and must stay out: it would send a stored answer before a handler checks who asks. Background work that ${entry} starts goes where main.go starts things, and stops where it stops them. Then delete ${entry}.` },
    { file: `${ADOPTION_FILE}, Dockerfile, Makefile`, do: `Point app.build at ./cmd/api, and nothing else in "app": the program's name, its arguments, the port and the variables stay, because the hosting has them. In the image, build the new package to the old file name (go build -o <the old path> ./cmd/api) and keep ENTRYPOINT and CMD. adopt lists every command that changed, in the decision record and at the end.` },
    ...(detected?.commands.length ? [{ file: detected.commands.join(", "), do: "Praxis's layers for other commands are cmd/worker, cmd/scheduler and cmd/seed. Move each command that stays into one of them, in a folder of its own when there are several (cmd/worker/<name>/main.go), with its work in the modules. One that only applies the migrations is replaced by cmd/migrate." }] : []),
    { file: "internal/http/server.go, cmd/api/main.go", do: "Keep the HTTP server's timeouts and Gin's settings, which no test sees: a long answer, a stream or a load balancer may depend on them. The reference has the old values; adopt compares them. A second listener, such as one for metrics, keeps its own." },
    { file: "openapi/openapi.yaml", do: "Describe every route, with the answers it gives today." },
    { file: ".golangci.yml, .go-arch-lint.yml, Makefile, the tests", do: "Copy the missing files and tests from the reference, and merge where the project has its own. What golangci-lint finds in code that was there before is not yours to correct: leave that linter or rule out for that file, under linters.exclusions.rules in .golangci.yml, and tell the person when it looks like a bug. Keep the project's own tests, in the package their code moved to. In the copied tests of cmd/api, give buildRouter what the application needs, and let TestEveryRouteIsUnderTheAPIPrefix skip the routes that are outside the prefix today. test/behaviour stays as it is." },
    { file: "Dockerfile, docker-compose.yml, .dockerignore, .env.example", do: "Merge these with the reference's, so docker compose up starts PostgreSQL, applies the migrations with cmd/migrate and starts the API. The image must keep what the application needs, such as programs and files, and start the way the present hosting expects." },
    ...(state.folder ? [{ file: "docker-compose.yml, Dockerfile", do: `Both are for ${state.folder}/ alone: the image is built with that folder as its context. If docker-compose.yml is new here, begin it with "name: ${String(state.config.name)}"; otherwise Compose names the containers and the data after the folder, and a ${path.posix.basename(state.folder)}/ of another repository on the same computer would share them.` }] : []),
    ...outsideStep(detected?.deployment ?? []),
    ...namedStep((detected?.outside ?? []).filter((file) => !detected?.deployment.includes(file))),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without (now: ${state.exclude.join(", ") || "none"}). If Compose names the API's service or port differently, set "runtime". Tell the person what you exclude.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It applies the old migrations with ${migrationTool.name} and the new one after them, as on a live database, compares the schema and every answer with what the old code gave (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records.` },
  ];
}

export function handoverSteps(state: GinState, commands: readonly ChangedCommand[], place: HandoverPlace<Pick<GinDetected, "deployment">>, logic?: LogicReport): FeatureStep[] {
  return [
    ...recordSteps(logic),
    { file: "AGENTS.md, CLAUDE.md, README.md", do: `Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command.${state.migratesAtStart ? " Say in AGENTS.md that the API also applies the migrations as it starts." : ""}` },
    { file: "AGENTS.md", do: "Say there how a route of this application is protected: which check it calls or is registered behind, and where Register gets it. praxiflow add resource and add endpoint write routes without one, so anybody could call them: whoever adds one must add the check. Tell the person too." },
    { file: `${BEHAVIOUR}/README.md`, do: `Say how these tests are run from now on: build and start the application on an empty database with the values under "environment" in ${ADOPTION_FILE}, then BASE_URL=http://127.0.0.1:${state.app.port} node --test --test-concurrency=1 ${BEHAVIOUR}/. Copy those values there: adopt removes ${ADOPTION_FILE} at the end.` },
    ...("APP_ENV" in state.environment ? [] : [{ do: "Tell the person that the new code reads APP_ENV, which the present hosting does not set. Until it is \"production\" there, an internal error on a route written with httpx.Fail names its cause in the answer. The routes that were there before are not affected." }]),
    ...(state.exclude.some((item) => item.startsWith(".github/workflows/")) ? [{ file: ".github/workflows/", do: "Add this step to the project's own CI, after actions/setup-go. It needs a PostgreSQL service and DATABASE_URL, as in the reference's ci.yml, and Node. Correct every step, and every file of your hosting, that names an old path.", code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }] : []),
    ...(state.folder ? repositorySteps(state.folder, { backend: "a Gin backend", needs: "a PostgreSQL service and DATABASE_URL" }, place) : []),
    ...tellSteps(state, commands),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (Docker builds and starts the API), then adds a resource and an endpoint and verifies again. When all of it passes, the adoption is finished." },
  ];
}

/** Files that name a folder that moved, though they build or start nothing: a web client that imports a text, a guide. */
const namedStep = (files: readonly string[]): FeatureStep[] =>
  files.length ? [{ file: `${files.slice(0, 20).join(", ")}${files.length > 20 ? ` and ${files.length - 20} more` : ""}`, do: "These files outside the project name a path inside it. Correct each path that moved, and nothing else in them: one that builds or imports from there breaks otherwise, and no check here runs it. Tell the person which you changed." }] : [];

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...finishSteps(undecided),
  { do: "The new migration, for the idempotency_keys and service_metadata tables, runs with your next deployment, the way your migrations always do." },
];
