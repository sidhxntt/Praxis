import path from "node:path";
import type { FeatureStep } from "../../../cli/feature";
import { praxisVersion } from "../../../config/record";
import type { PackageManager } from "../../../config/schema";
import { FEATURE_NAME, RESERVED_FEATURES } from "../../../generators/names";
import { BEHAVIOUR } from "../../behaviour";
import { repositorySteps } from "../../folder";
import type { LogicReport } from "../../logic";
import { featuresByPath, ServerState } from "../../server";
import { ADOPTION_FILE, ANSWERS_FILE, ChangedCommand, HandoverPlace } from "../../stack";
import { EXAMPLE_TEST, finishSteps, folderStep, outsideStep, recordSteps, ruleStep, tellSteps, waitingStep } from "../../steps";
import type { ExpressDetected } from "./detect";
import type { ExpressPlan } from "./foundation";

/* What the agent of an Express project does, stage by stage. */

export function behaviourSteps(state: ServerState): FeatureStep[] {
  const { app } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...folderStep(state),
    { file: ADOPTION_FILE, do: `Complete the list of routes. These ${state.routes.length} were found by reading the code; add every one that is registered another way, then show the person the whole list and ask whether anything is missing. "apiPrefix" (now ${state.apiPrefix ? `"${state.apiPrefix}"` : "\"\", the root"}) is where praxiflow add puts new routes later; routes elsewhere stay where they are.` },
    { file: ADOPTION_FILE, do: `Check "app": it builds with ${app.build ?? "no build command"}, starts with ${app.start}, listens on ${app.portVariable ? `the port in ${app.portVariable}` : `port ${app.port}`} and is tested with ${app.test ?? "no command"}.${empty.length ? ` Give a test value under "environment" to the variables it needs: ${empty.join(", ")}. Never a real secret: the file is committed.` : ""} The project's own tests get an empty PostgreSQL whose user may create more databases, such as one named *_test. No other service runs: for tests that need one (file storage, Redis), start it yourself and give its address here, or set app.test to a command that leaves them out by name. List those names under "testsLeftOut"; they go in the decision record.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: "Write tests of what the application does today, over HTTP, for every route: the status, the body, the headers that matter, signing in, and the errors, even where that looks wrong. Use Node's own test runner and send every request to BASE_URL. Import nothing from the project: its files move later and the tests must not change. The database is empty at first; create what a test needs through the API. Files run one after another. The tests run twice, each time on an empty database, and adopt records the shape of every answer they get: fields, types, content type and headers, never values. The later stages compare every answer with it, so make each route give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order.",
      code: EXAMPLE_TEST,
    },
    { do: "Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, starts a PostgreSQL of its own in Docker, and runs the tests against the old code there." },
  ];
}

export function foundationSteps(state: ServerState, plan: ExpressPlan, packageManager: PackageManager): FeatureStep[] {
  const steps: FeatureStep[] = [];
  if (plan.dependencies.length) steps.push({ file: "package.json", do: `Install the packages that were added (${plan.dependencies.join(", ")}): run ${packageManager} install, and keep the lockfile it writes.` });
  if (plan.versions.length) steps.push({ file: "package.json", do: `The new files are written for another major version of ${plan.versions.join(", ")}. If the build fails because of it, upgrade the package first, as a change of its own.` });
  if (state.foundation!.includes("src/platform/idempotency.ts")) {
    steps.push(
      { file: "prisma/schema.prisma", do: `Add this at the end: the table the new migration creates${/^generator /m.test(plan.schema) ? ", and a second client for the new files, until stage 3 joins the two" : ". The client the project has is where the new files look for it"}.`, code: plan.schema },
      { file: ".gitignore", do: "Add this line, if it is not covered.", code: "src/generated/" },
    );
  }
  steps.push(...waitingStep(plan));
  steps.push({ do: "Change nothing the application runs: nothing uses the new files yet. Build, run the project's tests, commit everything, then run praxiflow adopt --next." });
  return steps;
}

/** How the routers of the project must match paths. */
function matchingStep({ matching }: ServerState): string {
  const said = (what: string, how: string | undefined) => (how === undefined ? undefined : how === "same" ? `does not mind ${what}` : `minds ${what}`);
  const known = [said("a trailing slash", matching?.trailingSlash), said("the letter case of a path", matching?.letterCase)].filter(Boolean);
  return known.length === 2 || matching?.trailingSlash === matching?.letterCase && known.length
    ? `Match paths as today: the application ${known.join(" and ")}, and the reference is written that way. Give your own routers the same options as src/http/router.ts; the generators read them there. The probes of src/http/health.ts are new and stay exact.`
    : `Match paths as today${known.length ? ` (the application ${known[0]})` : ""}: Express's Router() minds neither a trailing slash nor the letter case, and Router({ strict: true, caseSensitive: true }), which Praxis writes, minds both. Give each router the options it had; the probes of src/http/health.ts are new and stay exact.`;
}

export function moveSteps(state: ServerState, reference: string, detected?: Pick<ExpressDetected, "deployment">): FeatureStep[] {
  const outside = state.routes.filter((route) => state.apiPrefix && !route.path.startsWith(`${state.apiPrefix}/`)).map((route) => `${route.method} ${route.path}`);
  return [
    ruleStep(),
    { file: reference, do: "This folder has what Praxis writes for a new project with this configuration, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. src/modules/examples is a generated module: the shape every feature takes, with the @praxis: comments the generators need." },
    { file: "src/modules/<feature>/", do: `Move one feature at a time, and commit each: index.ts with its router factory, routes.ts (HTTP only), service.ts (rules), repository.ts (the only file that uses the database), schemas.ts, errors.ts and a test beside them. Keep every @praxis: comment of the example. By their paths, the features could be: ${featuresByPath(state)}. Join or split them where the code says otherwise. A folder's name is made of lowercase letters, digits and underscores (${FEATURE_NAME.source}); ${[...RESERVED_FEATURES].slice(0, 4).join(", ")} are taken.` },
    { file: "src/modules/<feature>/routes.ts, src/http/router.ts", do: `Write each path in full below ${state.apiPrefix || "the root"}, router.get("/orders/:id", ...), and mount every module without a path of its own: router.use(createOrdersRouter(deps)). The generators add routes that way, and a module mounted under a path would serve them somewhere else. A route that must answer before a middleware (metrics, a webhook that needs the raw body) is no module: write it in a router of its own in src/http, which src/app.ts mounts where it is answered today. Praxis's checks read it there, and the generators add routes to modules only. ${matchingStep(state)}` },
    { file: "src/lib, src/middleware, src/services, src/worker and the like", do: "Praxis has no such folders. What talks to another system goes to src/platform; middleware to src/http/middleware; a service to the module that owns its data, exported from that module's index.ts when others use it; a helper of one module into that module. A background worker goes to src/jobs, with its handlers in the modules' jobs.ts; a module with only jobs needs no routes.ts. A worker's entry file reads the environment through loadConfig, as src/server.ts does: add it beside src/server.ts in eslint.config.js. Keep the names of the npm scripts that start things: a host may have the line itself, so adopt lists every command that changed, in the decision record and at the end." },
    { file: "src/config/index.ts", do: "Add the variables the application reads, under the names they have now, and pass the values on. Nothing outside src/config and src/server.ts reads process.env. No variable may become required, or be refused in production, that was not." },
    { file: "src/platform/", do: "Move what talks to other systems here, one adapter each. Use the database of src/platform/database.ts, then remove the old Prisma client and its generator; repositories keep the same models and queries." },
    { file: "src/app.ts, src/http/router.ts, src/server.ts", do: `Copy the three from the reference and merge the application in: the router mounts each module under ${state.apiPrefix || "the root"}. Keep today's behaviour: do not turn on Praxis's rate limits, security headers, CORS rules or body limit where the application has none, keep its own values where it has some, and keep its error format on its own routes. Praxis's requestId middleware sends an X-Request-ID header with every answer: where the application had none, take the setHeader line out, or tell the person that the header is new. AppError, which new modules throw, gets Praxis's error handler. Leave Praxis's idempotency middleware out unless the application had no such thing and the person wants it: it answers a repeated request from its store before a route checks who asks.${outside.length ? ` Routes outside the prefix (${outside.join(", ")}) go in a router in src/http that src/app.ts mounts.` : ""} Then delete the old entry file and point the start script at the new one.` },
    { file: "src/config/index.ts", do: "Keep the server's own timeouts, which no test sees: a long answer or a load balancer may depend on them. Set the defaults of HTTP_REQUEST_TIMEOUT_MS, HTTP_HEADERS_TIMEOUT_MS and HTTP_KEEP_ALIVE_TIMEOUT_MS to what the old entry file gives requestTimeout, headersTimeout and keepAliveTimeout. Where it sets none, use Node's own: 300000, 60000 and 5000. The same for the database, where Praxis brings limits an old application seldom has: DATABASE_STATEMENT_TIMEOUT_MS ends every query after 5 seconds, and DATABASE_CONNECT_TIMEOUT_MS a wait for a connection. Without such a limit in the old code, make both 0 (duration(0, 0)), which is none. Give TRUSTED_PROXIES the value of today's app.set(\"trust proxy\", ...) as its default, or every caller has the address of the proxy. adopt lists each of these that is not what it was with the code to read." },
    { file: "src/server.ts", do: "The reference stops at the start when the database does not answer, because lifecycle.register(createDatabase(...)) connects first. If the old application started without it, register only the stop: lifecycle.register({ name: \"database\", stop: () => database.stop!() })." },
    { file: "openapi/openapi.yaml", do: "Describe every route, with the answers it gives today." },
    { file: "package.json, test/, and the tool settings", do: "Copy the missing scripts, packages, tests and settings from the reference: test/, vitest.config.ts, eslint.config.js, .prettierrc.json, .prettierignore, .dependency-cruiser.cjs, tsconfig.json and tsconfig.build.json. Merge where the project has its own. Bring its tests to Vitest, or run both from the test script. test/support/app.ts builds your own createApp with test doubles, so every copied and generated test runs against the real application: give buildApp whatever createApp needs. Change a copied test where it expects a limit, a header, an error format or a refusal at the start (test/unit/config.test.ts) this API does not have, and no other way. praxiflow verify and CI give the integration tests and db:seed a DATABASE_URL and nothing else, not the values of ${ADOPTION_FILE}: test/support/env.ts sets the others, the tests' own set-up starts or replaces any other service, and db:seed must not ask for a variable it does not use. test/behaviour stays as it is, so add it to .prettierignore, and keep that file's other rules: they leave the files Praxis writes to Praxis." },
    { file: "Dockerfile, docker-compose.yml, .dockerignore, .env.example", do: "Merge these with the reference's, so docker compose up starts PostgreSQL, applies the migrations and starts the API. How the image is started and which port it uses must suit the present hosting." },
    ...(state.folder ? [{ file: "docker-compose.yml, Dockerfile", do: `Both are for ${state.folder}/ alone: the image is built with that folder as its context. If docker-compose.yml is new here, begin it with "name: ${String(state.config.name)}"; otherwise Compose names the containers and the data after the folder, and a ${path.posix.basename(state.folder)}/ of another repository on the same computer would share them.` }] : []),
    ...outsideStep(detected?.deployment ?? []),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without (now: ${state.exclude.join(", ")}). If Compose names the API's service or port differently, set "runtime". Tell the person what you exclude.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It runs the behaviour tests, compares every answer with what the old code gave (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records.` },
  ];
}

export function handoverSteps(state: ServerState, commands: readonly ChangedCommand[] = [], place?: HandoverPlace<Pick<ExpressDetected, "deployment">>, logic?: LogicReport): FeatureStep[] {
  return [
    ...recordSteps(logic),
    { file: "AGENTS.md, CLAUDE.md, README.md", do: "Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command." },
    ...(state.exclude.some((item) => item.startsWith(".github/workflows/")) ? [{ file: ".github/workflows/", do: "Add this step to the project's own CI, after its install step. It needs a PostgreSQL service and DATABASE_URL, as in the reference's ci.yml. Correct every step, and every file of your hosting, that names an old path.", code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }] : []),
    ...(state.folder && place ? repositorySteps(state.folder, { backend: "an Express backend", needs: "a PostgreSQL service and DATABASE_URL" }, place) : []),
    ...tellSteps(state, commands),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (Docker builds and starts the API), then adds a resource and an endpoint and verifies again. When all of it passes, the adoption is finished." },
  ];
}

export const finishedSteps = (undecided: LogicReport["functions"] = []): FeatureStep[] => [
  ...finishSteps(undecided),
  { do: "The new migration for the idempotency_keys table runs with your next deployment, the way your migrations always do." },
  { do: "praxiflow add writes new routes without a sign-in, because it does not know the project's own. Put yours in front of them before they are released." },
];
