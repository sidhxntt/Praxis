import { spawnSync } from "node:child_process";
import { resolveCommand } from "../commands";
import {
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
import { commandStep, DEPENDENCIES_STEP, note, notAvailable, projectFinding } from "./common";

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

// ---------------------------------------------------------------------------
// The integration tests' PostgreSQL
// ---------------------------------------------------------------------------

/** A database the person provides instead of the one verify starts. */
export const DATABASE_URL_VARIABLE = "PRAXIS_VERIFY_DATABASE_URL";
const DATABASE_STATE = "tests.database";
const DATABASE_STEP = "tests.database";

interface DatabaseState {
  url: string;
  /** The Compose project verify started, when it started one. */
  run?: ComposeRun;
  release?: () => void;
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
  title: "test database (PostgreSQL)",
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
      const override = writeOverride(overrideYaml(read.config));
      const run: ComposeRun = { file, override, name, config: read.config };
      const down = runCommandFor(context, run, ["down", "--volumes", "--remove-orphans"]);
      const release = context.onInterrupt(() => {
        spawnSync(down.command, down.args, { cwd: down.cwd, stdio: "ignore" });
        removeOverride(override);
      });
      context.state.set(DATABASE_STATE, { url: "", run, release } satisfies DatabaseState);
      const up = runCommandFor(context, run, ["up", "--wait", "--wait-timeout", "300", service]);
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
      state = { url: postgresUrl(read.config.services![service], port), run, release };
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

/** The database URL for the integration tests, once databaseStep has run. */
function databaseEnv(context: VerifyContext): Record<string, string> | undefined {
  const state = context.state.get(DATABASE_STATE) as DatabaseState | undefined;
  return state?.url ? { DATABASE_URL: state.url } : undefined;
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

/** Supabase's own tests: pgTAP (supabase test db) and Deno tests for Edge Functions; filled in by phase 4. */
export const platformTestsStep: VerifyStep = {
  id: "tests.platform",
  phase: "tests",
  title: "platform tests",
  applies: (context) => context.project.backend?.architecture === "serverless" && context.project.backend.platform === "supabase",
  requires: () => [
    tool("supabase", "to run the database tests (supabase test db)"),
    tool("deno", "to test the Edge Functions"),
  ],
  run: async (context) =>
    notAvailable(context, "Database tests (pgTAP) and Edge Function tests", "supabase test db && deno test supabase/functions"),
};

export const TEST_STEPS: readonly VerifyStep[] = [unitTestsStep, databaseStep, integrationTestsStep, databaseDownStep, platformTestsStep];
