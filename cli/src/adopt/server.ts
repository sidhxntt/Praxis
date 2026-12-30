import path from "node:path";
import { z } from "zod";
import { UsageError } from "../cli/terminal";
import { RESERVED_FEATURES } from "../generators/names";
import { tail } from "../verify/parse";
import type { Finding } from "../verify/types";
import { matchingOf, MatchingFix, parseAnswers, serializeAnswers } from "./answers";
import { proveBehaviour, reason, testCommand, TEST_TIMEOUT_MS } from "./behaviour";
import type { AppRoute } from "./routes";
import { answers, freePort, Sandbox, SandboxOptions, withApplication, withSandbox } from "./sandbox";
import { ADOPTION_FILE, COMMON_STATE, Detected, finding, StageJob, StageRun } from "./stack";

/*
 * What the stacks share that are one HTTP server with PostgreSQL: the facts
 * about the application, their part of praxis.adoption.json, and running the
 * project and its behaviour tests in the sandbox. A stack gives the commands.
 */

/** How the application is built, started and tested today. Kept in praxis.adoption.json, where it can be corrected. */
export interface AppFacts {
  /** The file the application starts from. */
  entry: string | null;
  /** Command lines; null when the project has none. */
  build: string | null;
  start: string;
  test: string | null;
  /** The variable that sets the port, or null when the port is fixed in the code. */
  portVariable: string | null;
  port: number;
  /** The variables that hold a PostgreSQL address. adopt sets every one to its own database. */
  databaseVariables: string[];
  /** The PostgreSQL image of the throwaway database; null uses the one Praxis projects run. */
  postgresImage: string | null;
}

export interface ServerDetected extends Detected {
  packageManager: string;
  versions: Record<string, string>;
  app: AppFacts;
  /** Names of the environment variables the code and .env.example mention. Never their values. */
  environment: string[];
  migrations: string[];
  /** CI and hosting files that are there already. One outside the project's folder starts with ../, and is listed when it names the folder. */
  deployment: string[];
  routes: AppRoute[];
}

/* ----------------------------------------------------- praxis.adoption.json */

const nullableText = z.string().min(1).nullable();
/** The order is the order in the file. */
export const serverState = z.strictObject({
  $comment: COMMON_STATE.$comment,
  praxisVersion: COMMON_STATE.praxisVersion,
  startCommit: COMMON_STATE.startCommit,
  stage: COMMON_STATE.stage,
  config: COMMON_STATE.config,
  app: z.strictObject({
    entry: nullableText,
    build: nullableText,
    start: z.string().min(1),
    test: nullableText,
    portVariable: nullableText,
    port: z.number().int().min(1).max(65535),
    databaseVariables: z.array(z.string().regex(/^[A-Za-z_]\w*$/)).min(1),
    postgresImage: nullableText,
  }),
  environment: z.record(z.string().regex(/^[A-Za-z_]\w*$/), z.string()),
  /** The path the API is under, "" for the root. Praxis's generators write new routes under it. */
  apiPrefix: z.string().regex(/^(?:\/[A-Za-z0-9._~-]+)*$/),
  /** How praxiflow verify reaches the API in Compose, when that differs from Praxis's: see praxis.architecture.json. */
  runtime: z.strictObject({ service: z.string().optional(), port: z.number().int().optional(), healthPaths: z.array(z.string()).optional() }).optional(),
  folder: COMMON_STATE.folder,
  exclude: COMMON_STATE.exclude,
  routes: z.array(z.strictObject({ method: z.string().regex(/^[A-Z]+$/), path: z.string().startsWith("/"), source: z.string().optional(), note: z.string().min(1).optional() })).min(1),
  testsLeftOut: COMMON_STATE.testsLeftOut,
  accepted: COMMON_STATE.accepted,
  answers: COMMON_STATE.answers,
  /** How the old application treated a trailing slash and the letter case of a path. */
  matching: z.strictObject({ trailingSlash: z.enum(["same", "different"]).optional(), letterCase: z.enum(["same", "different"]).optional() }).optional(),
  behaviour: COMMON_STATE.behaviour,
  /** How the application was started then: the present hosting depends on it. */
  started: z.strictObject({ start: z.string(), portVariable: nullableText, port: z.number(), environment: z.array(z.string()) }).optional(),
  foundation: COMMON_STATE.foundation,
});
export type ServerState = z.infer<typeof serverState>;

const COMMENT = `Correct "app", complete "routes", list under "testsLeftOut" the tests that cannot run here, and give test values under "environment" (never a real secret: this file is committed). praxiflow adopt --next writes the rest.`;

export function newState(detected: ServerDetected, config: object, startCommit: string, praxisVersion: string): ServerState {
  const { app } = detected;
  const names = detected.environment.filter((name) => !app.databaseVariables.includes(name) && name !== app.portVariable && name !== "NODE_ENV");
  return {
    $comment: COMMENT,
    praxisVersion,
    startCommit,
    stage: "behaviour",
    config: { ...config },
    app,
    environment: Object.fromEntries(names.map((name) => [name, ""])),
    apiPrefix: apiPrefixFor(detected.routes),
    ...(detected.folder ? { folder: detected.folder } : {}),
    exclude: [],
    testsLeftOut: [],
    accepted: [],
    routes: detected.routes,
  };
}

/** The test values must not lead to a real database. */
export function checkEnvironment(state: ServerState): void {
  for (const [name, setting] of Object.entries(state.environment)) {
    if (state.app.databaseVariables.includes(name) || /\bpostgres(ql)?:\/\//.test(setting)) {
      throw new UsageError(`${ADOPTION_FILE}: "environment" must not hold a database address (${name}). adopt gives the application a database of its own; list the variable's name under app.databaseVariables.`);
    }
  }
}

/** The prefix the project's API is under: what every route but the probes shares. */
export function apiPrefixFor(routes: ReadonlyArray<{ path: string }>): string {
  const paths = routes.map((route) => route.path.split("/").slice(1)).filter((parts) => !/^(health\w*|live\w*|ready\w*|ping|status|metrics|favicon\.ico|)$/.test(parts[0]));
  const shared: string[] = [];
  for (let index = 0; paths.length > 0 && paths.every((parts) => parts.length > index + 1 && parts[index] === paths[0][index]); index += 1) {
    if (!/^(api|rest|v\d+)$/.test(paths[0][index])) break;
    shared.push(paths[0][index]);
  }
  return shared.length ? `/${shared.join("/")}` : "";
}

/** Which routes belong together, by the first part of their path under the prefix: "users (GET /api/users); orders (...)". */
export function featuresByPath(state: ServerState): string {
  const groups = new Map<string, string[]>();
  for (const route of state.routes) {
    if (state.apiPrefix && !route.path.startsWith(`${state.apiPrefix}/`)) continue;
    const parts = route.path.slice(state.apiPrefix.length).split("/").filter((part) => part && !/^(api|v\d+)$/.test(part) && !/^[:*{]/.test(part));
    const name = featureName(parts[0] ?? "root");
    groups.set(name, [...(groups.get(name) ?? []), `${route.method} ${route.path}`]);
  }
  return [...groups].map(([name, routes]) => `${name} (${routes.join(", ")})`).join("; ");
}

/** A folder name the generators accept. */
function featureName(part: string): string {
  const name = part.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "") || "root";
  return RESERVED_FEATURES.has(name) ? `${name}_status` : name;
}

/* ---------------------------------------------------- reading a repository */

/** The PostgreSQL image a Compose file of the project names, when it names one. */
export function composeImage(files: ReadonlyMap<string, string>): string | null {
  const compose = [...files.keys()].filter((file) => /^(docker-)?compose(\.[\w-]+)?\.ya?ml$/.test(file));
  const image = compose.map((file) => /image:\s*["']?(\S*(?:postgres|postgis|pgvector|timescale)\S*?)["']?\s*$/m.exec(files.get(file)!)?.[1]).find((value) => value && !value.includes("$"));
  return image ?? null;
}

/** The variables that hold a database address: those the code was seen to use for one, and those named like one. */
export const databaseVariables = (names: readonly string[], seen: readonly string[]): string[] =>
  [...new Set(["DATABASE_URL", ...seen, ...names.filter((name) => /^(?:DATABASE|DB|POSTGRES|POSTGRESQL|PG|DIRECT|SHADOW)(?:_\w+)?_(?:URL|URI|DSN)$/.test(name))])].sort();

/** A variable that holds a part of a database address only. */
export const isAddressPart = (name: string): boolean => /^(DB|DATABASE|POSTGRES|PG)_?HOST(NAME)?$/.test(name);

/* ------------------------------------------------------------- the checks */

/** What the present hosting relies on: the start command, the port and which variables are set. */
export const startedWith = ({ app, environment }: ServerState) => ({
  start: app.start, portVariable: app.portVariable, port: app.port, environment: Object.entries(environment).filter(([, value]) => value !== "").map(([name]) => name).sort(),
});

/** Stages 3 and 4: the present hosting can still start it. */
export function startFindings(state: ServerState): Finding[] {
  const now = startedWith(state);
  const then = state.started;
  if (!then || JSON.stringify(now) === JSON.stringify(then)) return [];
  return [finding("start-changed", `The application was started with ${JSON.stringify(then)} and now needs ${JSON.stringify(now)}. The present hosting would not start it.`, "Keep the start command, the port and the variables as they were; give a new variable a default.", ADOPTION_FILE)];
}

/** The variables still without a test value: the usual cause when something does not start. */
function unset(state: ServerState): string {
  const names = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return names.length ? ` No .env file is read here: give a test value under "environment" in praxis.adoption.json to the ones it needs of ${names.join(", ")}.` : "";
}

/** A command of the project. */
export interface ProjectStep {
  /** "Building". */
  say: string;
  /** adopt/<rule> of the finding when it fails. */
  rule: string;
  /** The command line, as the finding shows it. */
  display: string;
  command: string | string[];
  /** The address every database variable gets. */
  database: string;
  fix: string;
}

export interface ServerCommands {
  /** Install, generate, build. */
  prepare: ProjectStep[];
  /** Applies the project's migrations to an empty database. */
  migrate(database: string): ProjectStep;
  /** The project's own tests; undefined when it has none. */
  tests?: ProjectStep;
  matching: MatchingFix;
}

/** The sandbox of a server: the copy, and PostgreSQL. `image` is the one Praxis projects run; the project's own is used when it names one. */
export function withServer<T>(job: Pick<StageJob<ServerState>, "root" | "state" | "progress">, image: string, use: (sandbox: Sandbox) => Promise<T>, more: Pick<SandboxOptions, "folder" | "query"> = {}): Promise<T> {
  const { app, environment } = job.state;
  job.progress("Starting PostgreSQL in Docker (the first time, Docker downloads its image)");
  return withSandbox(job.root, {
    image: app.postgresImage ?? image,
    databaseVariables: app.databaseVariables,
    environment: Object.fromEntries(Object.entries(environment).filter(([, value]) => value !== "")),
    ...more,
  }, use);
}

/** Installs, builds, migrates, tests and starts the copy, and runs the behaviour tests against it. Stops at the first step that fails. */
export async function runServer(sandbox: Sandbox, job: Pick<StageJob<ServerState>, "state" | "tests" | "progress" | "recorded">, { prepare, migrate, tests: own, matching }: ServerCommands): Promise<StageRun<ServerState>> {
  const { state, progress, recorded } = job;
  const { app } = state;
  const { databases } = sandbox;
  const perform = async (step: ProjectStep): Promise<Finding[]> => {
    progress(step.say);
    const result = await sandbox.run(step.command, sandbox.env(step.database));
    return result.code === 0 ? [] : [finding(step.rule, `"${step.display}" failed: ${reason(result)}`, `${step.fix}${unset(state)}`)];
  };
  for (const step of [...prepare, migrate(databases.tests), migrate(databases.behaviour), ...(own ? [own] : [])]) {
    const failed = await perform(step);
    if (failed.length) return { findings: failed, coverage: [] };
  }

  let database = databases.behaviour;
  const { record, ...proof } = await proveBehaviour(job, {
    matching,
    async serve(use) {
      const port = app.portVariable ? await freePort() : app.port;
      if (!app.portVariable && (await answers(port))) return { findings: [finding("port", `Port ${port} is in use, and the application always listens there.`, "Stop what is using it, or read the port from a variable and name it under app.portVariable in praxis.adoption.json.")] };
      progress("Starting the application");
      const env = sandbox.env(database, app.portVariable ? { [app.portVariable]: String(port) } : {});
      const { value, problem, output } = await withApplication({ command: app.start, cwd: sandbox.directory, env }, port, async () => ({ value: await use(port) }));
      return value ?? { findings: [finding("start", `"${app.start}" did not start the application: ${problem}.${output.trim() ? `\n${tail(output, 15)}` : ""}`, `Correct "app" in praxis.adoption.json when the command or the port is wrong.${unset(state)}`)] };
    },
    again() {
      database = databases.again;
      return perform(migrate(database));
    },
    test: (file, address) => sandbox.run(testCommand(path.relative(sandbox.directory, path.join(sandbox.copy, file))), sandbox.env(database, { BASE_URL: address }), TEST_TIMEOUT_MS),
  }, state.stage === "behaviour" ? undefined : parseAnswers(recorded!));
  return { ...proof, ...(record ? { recorded: { text: serializeAnswers(record), state: { matching: matchingOf(record), started: startedWith(state) } } } : {}) };
}
