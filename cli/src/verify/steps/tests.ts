import { spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { resolveCommand } from "../commands";
import {
  type ComposeConfig,
  composeCommand,
  composeFile,
  composeProjectName,
  ComposeRun,
  hostPort,
  overrideYaml,
  postgresService,
  postgresUrl,
  readComposeConfig,
  removeOverride,
  runCommandFor,
  writeOverride,
} from "../compose";
import { tail } from "../parse";
import { ARCHITECTURE_FILE } from "../project";
import { tool, toolOr } from "../tools";
import type { StepOutcome, VerifyContext, VerifyStep } from "../types";
import { commandStep, DEPENDENCIES_STEP, frontendStep, note, notAvailable, projectFinding } from "./common";
import {
  exceptSupabase,
  supabaseDatabaseLintStep,
  supabaseDatabaseTestsStep,
  supabaseStartStep,
  supabaseTestsStopStep,
  supabaseTypesStep,
  supabaseUnitTestsStep,
} from "./supabase";

const TEST_TIMEOUT_MS = 20 * 60 * 1000;

export const unitTestsStep = commandStep({
  id: "tests.unit",
  phase: "tests",
  title: "unit tests",
  purpose: "test",
  genericRule: "test/failed",
  timeoutMs: TEST_TIMEOUT_MS,
  fixAt: (display, location) => `Fix the failing test at ${location}, or the code it tests, then run: ${display}`,
  notConfigured: () =>
    note(
      "verify/not-configured",
      `No test command is configured: there is no "test" script and no commands.test in ${ARCHITECTURE_FILE}.`,
      `Add a "test" script to package.json, or set commands.test in ${ARCHITECTURE_FILE}.`,
    ),
});

export const frontendTestsStep = frontendStep({
  id: "tests.frontend",
  phase: "tests",
  title: "frontend tests",
  purpose: "test",
  genericRule: "test/failed",
  timeoutMs: TEST_TIMEOUT_MS,
  fixAt: (display, location) => `Fix the failing test at ${location}, or the code it tests, then run: ${display}`,
});

// ---------------------------------------------------------------------------
// The integration tests' PostgreSQL
// ---------------------------------------------------------------------------

/** A database the person provides instead of the one verify starts. */
export const DATABASE_URL_VARIABLE = "PRAXIS_VERIFY_DATABASE_URL";
const DATABASE_STATE = "tests.database";
const DATABASE_STEP = "tests.database";

interface DatabaseState {
  url: string;
  /** What the capabilities' services need the tests to know (REDIS_URL, KAFKA_BROKERS ...). */
  env?: Record<string, string>;
  /** The Compose project verify started, when it started one. */
  run?: ComposeRun;
  release?: () => void;
}

// ---------------------------------------------------------------------------
// The capabilities' services
// ---------------------------------------------------------------------------

/**
 * A backing service the integration tests of a capability talk to, started
 * from the project's Compose file beside PostgreSQL, with the variables the
 * tests read: the same names and values the generated CI job sets.
 */
interface TestService {
  /** Capabilities (in the architecture record's resolved list) whose tests need it. */
  capabilities: readonly string[];
  /** The Compose service: by name, or by image. */
  find(config: ComposeConfig): string | undefined;
  /** Container ports the tests reach. */
  ports: readonly number[];
  /** A container port that must be published on a port verify chooses (Kafka's advertised listener). */
  advertised?: number;
  /** One-shot Compose services to run once the service is up (topic creation). */
  init?: readonly string[];
  env(ports: Readonly<Record<number, number>>, config: ComposeConfig): Record<string, string>;
}

const byName = (name: string, image: RegExp) => (config: ComposeConfig): string | undefined => {
  const services = config.services ?? {};
  if (services[name]) return name;
  return Object.keys(services).sort().find((service) => image.test(services[service].image ?? ""));
};

/** The API service's own value for a variable, as the Compose file sets it. */
const apiValue = (config: ComposeConfig, key: string): string | undefined => {
  const value = config.services?.api?.environment?.[key];
  return typeof value === "string" && value ? value : undefined;
};

export const TEST_SERVICES: readonly TestService[] = [
  {
    capabilities: ["redis-cache"],
    find: byName("redis", /(^|\/)(redis|valkey)(:|@|$)/),
    ports: [6379],
    env: (ports) => ({ REDIS_URL: `redis://127.0.0.1:${ports[6379]}/0` }),
  },
  {
    capabilities: ["kafka"],
    find: byName("redpanda", /redpanda|(^|\/)kafka(:|@|$)/),
    ports: [19092],
    advertised: 19092,
    init: ["kafka-init"],
    env: (ports) => ({ KAFKA_BROKERS: `127.0.0.1:${ports[19092]}` }),
  },
  {
    capabilities: ["search"],
    find: byName("elasticsearch", /elasticsearch\/elasticsearch|opensearch/),
    ports: [9200],
    env: (ports) => ({ ELASTICSEARCH_URL: `http://127.0.0.1:${ports[9200]}` }),
  },
  {
    capabilities: ["object-storage"],
    find: byName("object-storage", /versitygw|minio/),
    ports: [7070],
    env: (ports, config) => {
      const env: Record<string, string> = { S3_ENDPOINT: `http://127.0.0.1:${ports[7070]}` };
      for (const key of ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY"]) {
        const value = apiValue(config, key);
        if (value) env[key] = value;
      }
      return env;
    },
  },
  {
    capabilities: ["email-tasks"],
    find: byName("mailpit", /mailpit/),
    ports: [1025, 8025],
    env: (ports) => ({
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(ports[1025]),
      SMTP_USE_TLS: "false",
      MAILPIT_URL: `http://127.0.0.1:${ports[8025]}`,
    }),
  },
];

/** The services the project's capabilities need, found in its Compose file; and the ones it lacks. */
export function testServices(
  capabilities: readonly string[],
  config: ComposeConfig,
): { found: Array<{ spec: TestService; service: string }>; missing: string[] } {
  const found: Array<{ spec: TestService; service: string }> = [];
  const missing: string[] = [];
  for (const spec of TEST_SERVICES) {
    if (!spec.capabilities.some((capability) => capabilities.includes(capability))) continue;
    const service = spec.find(config);
    if (service) found.push({ spec, service });
    else missing.push(spec.capabilities.join(", "));
  }
  return { found, missing };
}

/**
 * The broker's command with the external address it advertises moved to the
 * host port verify chose (it still listens on the container port), so a
 * client on the host that bootstraps from it is sent back to that port.
 * Undefined when the command advertises no external listener on `container`.
 */
export function advertisedCommand(command: string[] | string | null | undefined, container: number, published: number): string[] | undefined {
  const parts = Array.isArray(command) ? [...command] : typeof command === "string" ? command.split(/\s+/).filter(Boolean) : [];
  const external = new RegExp(`(external://)[^,\\s]+:${container}\\b`);
  let changed = false;
  const advertise = (value: string) => value.replace(external, (_match, scheme: string) => {
    changed = true;
    return `${scheme}127.0.0.1:${published}`;
  });
  const next = parts.map((part, index) => {
    if (part.startsWith("--advertise-kafka-addr=")) return advertise(part);
    return index > 0 && parts[index - 1] === "--advertise-kafka-addr" ? advertise(part) : part;
  });
  return changed ? next : undefined;
}

/** A free TCP port on the loopback interface. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

/**
 * The database the integration tests use when verify does not start one:
 * PRAXIS_VERIFY_DATABASE_URL, or in CI (CI=true) the DATABASE_URL the job
 * provides, as the generated CI does with its PostgreSQL service. A local
 * DATABASE_URL is never used: it usually points at the person's own
 * development database, which the tests would write to.
 */
export function externalDatabaseUrl(context: VerifyContext): string | undefined {
  const explicit = context.env[DATABASE_URL_VARIABLE]?.trim();
  if (explicit) return explicit;
  if (context.env.CI === "true" && context.env.DATABASE_URL?.trim()) return context.env.DATABASE_URL.trim();
  return undefined;
}

const hasIntegrationTests = (context: VerifyContext) =>
  context.project.backend?.architecture === "server" && resolveCommand(context.project, "test:integration") !== undefined;

const startsDatabase = (context: VerifyContext) =>
  hasIntegrationTests(context) && externalDatabaseUrl(context) === undefined && composeFile(context) !== undefined;

function migrationFailure(display: string, detail: string): StepOutcome {
  return {
    ok: false,
    findings: [projectFinding(
      "tests/migrate",
      `The migrations did not apply to the test database ("${display}"): ${detail}`,
      `Run "${display}" against an empty PostgreSQL database and fix the migration it stops at (never edit one that is already applied; add a new one).`,
    )],
  };
}

/**
 * Starts PostgreSQL for the integration tests (the Compose file's postgres
 * service, on a free port, in a Compose project of its own) and applies the
 * migrations to it with the project's migrate command.
 */
export const databaseStep: VerifyStep = {
  id: DATABASE_STEP,
  phase: "tests",
  title: "test database and services",
  applies: (context) => hasIntegrationTests(context) && (externalDatabaseUrl(context) !== undefined || composeFile(context) !== undefined),
  requires: (context) => startsDatabase(context)
    ? [toolOr(
      tool("docker", "to start PostgreSQL for the integration tests"),
      `set ${DATABASE_URL_VARIABLE} to a PostgreSQL database verify may migrate and test against`,
    )]
    : [],
  needs: [DEPENDENCIES_STEP],
  async run(context) {
    const external = externalDatabaseUrl(context);
    let state: DatabaseState;
    if (external) {
      state = { url: external };
    } else {
      const file = composeFile(context)!;
      const name = composeProjectName(context, "tests");
      const read = await readComposeConfig(context, file, name);
      if (!read.config) {
        return { ok: false, findings: [projectFinding("tests/compose-config", `"${read.display}" failed: ${read.error}`, `Run "${read.display}" and fix the Compose file it reports.`)] };
      }
      const service = postgresService(read.config);
      if (!service) {
        return note(
          "verify/not-configured",
          "The Compose file has no PostgreSQL service, so verify cannot start a database for the integration tests.",
          `Add the postgres service back to ${file}, or set ${DATABASE_URL_VARIABLE} to a PostgreSQL database.`,
        );
      }
      // The capabilities' services (Redis, Kafka, Elasticsearch, S3, Mailpit), as the CI job starts them.
      const capabilities = context.project.record?.capabilities ?? [];
      const { found, missing } = testServices(capabilities, read.config);
      if (missing.length > 0) {
        return {
          ok: false,
          findings: [projectFinding(
            "tests/services",
            `The Compose file has no service for ${missing.join("; ")}, whose integration tests need one.`,
            `Restore the service in ${file} (praxiflow diff shows what Praxis wrote), or set ${DATABASE_URL_VARIABLE} and provide the services yourself.`,
          )],
        };
      }
      const fixed: Record<string, { published: Record<number, number>; command?: string[] }> = {};
      for (const { spec, service } of found) {
        if (spec.advertised === undefined) continue;
        const published = await freePort();
        const command = advertisedCommand(read.config.services?.[service]?.command, spec.advertised, published);
        fixed[service] = { published: { [spec.advertised]: published }, ...(command ? { command } : {}) };
      }
      const override = writeOverride(overrideYaml(read.config, {}, fixed));
      const run: ComposeRun = { file, override, name, config: read.config };
      const down = runCommandFor(context, run, ["down", "--volumes", "--remove-orphans"]);
      const release = context.onInterrupt(() => {
        spawnSync(down.command, down.args, { cwd: down.cwd, stdio: "ignore" });
        removeOverride(override);
      });
      context.state.set(DATABASE_STATE, { url: "", run, release } satisfies DatabaseState);
      const up = runCommandFor(context, run, ["up", "--wait", "--wait-timeout", "300", service, ...found.map((item) => item.service)]);
      const started = await context.run(up, { timeoutMs: 10 * 60 * 1000 });
      if (started.code !== 0 || started.error || started.timedOut) {
        const detail = started.error ?? (started.timedOut ? "it did not finish in time" : tail(started.output, 15));
        return {
          ok: false,
          findings: [projectFinding(
            "tests/database",
            `PostgreSQL for the integration tests did not start ("${up.display}"): ${detail}`,
            `Check that Docker is running and can pull ${read.config.services?.[service]?.image ?? "the postgres image"}; read the logs with: ${composeCommand(context, file, name, ["logs", service]).display}`,
          )],
        };
      }
      const port = await hostPort(context, run, service, 5432);
      if (port === undefined) {
        return { ok: false, findings: [projectFinding("tests/database", `The ${service} service publishes no port for 5432, so the tests cannot reach it.`, `Publish it in ${file} (ports: "127.0.0.1:5432:5432").`)] };
      }
      const env: Record<string, string> = {};
      for (const { spec, service: name_ } of found) {
        const ports: Record<number, number> = {};
        for (const target of spec.ports) {
          const published = fixed[name_]?.published[target] ?? await hostPort(context, run, name_, target);
          if (published === undefined) {
            return { ok: false, findings: [projectFinding("tests/services", `The ${name_} service publishes no port for ${target}, so the integration tests cannot reach it.`, `Publish it in ${file} (ports: "127.0.0.1:${target}:${target}").`)] };
          }
          ports[target] = published;
        }
        for (const init of spec.init ?? []) {
          if (!read.config.services?.[init]) continue;
          const once = await context.run(runCommandFor(context, run, ["run", "--rm", init]), { timeoutMs: 5 * 60 * 1000 });
          if (once.code !== 0 || once.error || once.timedOut) {
            return { ok: false, findings: [projectFinding("tests/services", `"${init}" did not finish for the integration tests: ${once.error ?? tail(once.output, 15)}`, `Run it with: ${composeCommand(context, file, name, ["run", "--rm", init]).display}`)] };
          }
        }
        Object.assign(env, spec.env(ports, read.config));
      }
      state = { url: postgresUrl(read.config.services![service], port), env, run, release };
    }
    context.state.set(DATABASE_STATE, state);
    const migrate = resolveCommand(context.project, "migrate");
    if (!migrate) return { ok: true, findings: [] };
    const spec = { ...migrate.spec, env: { ...migrate.spec.env, DATABASE_URL: state.url } };
    const result = await context.run(spec, { timeoutMs: 5 * 60 * 1000 });
    if (result.code === 0 && !result.error && !result.timedOut) return { ok: true, findings: [] };
    return migrationFailure(spec.display, result.error ?? (result.timedOut ? "it did not finish in time" : tail(result.output, 15)));
  },
};

/** The database URL and the services' variables for the integration tests, once databaseStep has run. */
function databaseEnv(context: VerifyContext): Record<string, string> | undefined {
  const state = context.state.get(DATABASE_STATE) as DatabaseState | undefined;
  return state?.url ? { ...state.env, DATABASE_URL: state.url } : undefined;
}

export const integrationTestsStep = commandStep({
  id: "tests.integration",
  phase: "tests",
  title: "integration tests",
  purpose: "test:integration",
  genericRule: "test/failed",
  timeoutMs: TEST_TIMEOUT_MS,
  needs: [DATABASE_STEP],
  env: databaseEnv,
  fixAt: (display, location) => `Fix the failing integration test at ${location}, or the code it tests, then run: ${display}`,
  notConfigured: (context) =>
    note(
      "verify/not-configured",
      "No separate integration test command is configured; the unit test command runs every test the project has.",
      context.project.record
        ? `To run integration tests apart, add a "test:integration" script or set commands["test:integration"] in ${ARCHITECTURE_FILE}.`
        : "No action needed for a project generated by Praxis 1.x.",
    ),
});

/** Removes the PostgreSQL verify started for the tests, whatever happened. */
export const databaseDownStep: VerifyStep = {
  id: "tests.database-down",
  phase: "tests",
  title: "stop the test database",
  applies: startsDatabase,
  always: true,
  async run(context) {
    const state = context.state.get(DATABASE_STATE) as DatabaseState | undefined;
    if (!state?.run) return { ok: true, findings: [] };
    const down = runCommandFor(context, state.run, ["down", "--volumes", "--remove-orphans"]);
    const result = await context.run(down, { timeoutMs: 5 * 60 * 1000 });
    removeOverride(state.run.override);
    state.release?.();
    context.state.delete(DATABASE_STATE);
    if (result.code === 0 && !result.error) return { ok: true, findings: [] };
    return {
      ok: false,
      findings: [projectFinding("tests/database-down", `"${down.display}" failed: ${result.error ?? tail(result.output, 10)}`, `Remove it by hand: docker compose -p ${state.run.name} down --volumes --remove-orphans`)],
    };
  },
};

export const TEST_STEPS: readonly VerifyStep[] = [
  exceptSupabase(unitTestsStep),
  supabaseUnitTestsStep,
  frontendTestsStep,
  databaseStep,
  exceptSupabase(integrationTestsStep),
  databaseDownStep,
  supabaseStartStep,
  supabaseDatabaseTestsStep,
  supabaseDatabaseLintStep,
  supabaseTypesStep,
  supabaseTestsStopStep,
];
