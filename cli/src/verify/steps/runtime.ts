import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { apiPrefixOf, withApiPrefix } from "../../foundation/model";
import { resolveCommand } from "../commands";
import {
  composeCommand,
  type ComposeConfig,
  composeFile,
  composeProjectName,
  ComposeRun,
  hostPort,
  missingSecrets,
  overrideYaml,
  postgresService,
  postgresUrl,
  readComposeConfig,
  removeOverride,
  runCommandFor,
  targetPorts,
  throwawaySecret,
  writeOverride,
} from "../compose";
import { tail } from "../parse";
import { ARCHITECTURE_FILE, describeStack } from "../project";
import { probeFindings, runCapabilityProbes } from "../probes";
import { tool } from "../tools";
import type { CommandSpec, Finding, StepOutcome, VerifyContext, VerifyStep } from "../types";
import { databaseCommandEnv, databaseScheme, externalDatabaseUrl, noDatabase, note, notAvailable, projectFinding } from "./common";
import {
  supabaseFunctionsStep,
  supabaseIdempotencyStep,
  supabaseProbesStep,
  supabaseRateLimitStep,
  supabaseRuntimeStopStep,
} from "./supabase";

export { composeFile, composeProjectName, publishedPort } from "../compose";

/**
 * The runtime phase (left out by --fast): bring the whole project up with
 * Docker Compose (on free loopback ports, with throwaway values for the
 * secrets nothing sets), apply the migrations, seed when the project has a
 * seed command, call the health endpoints, run the capability probes, then
 * tear everything down, whatever happened before.
 */

/** The health endpoints every server stack serves (spec 5.5), under the project's API prefix. */
export const DEFAULT_HEALTH_PATHS = ["/api/v1/health/live", "/api/v1/health/ready", "/api/v1/health/startup"];
export const DEFAULT_API_SERVICE = "api";
export const DEFAULT_API_PORT = 8080;

const UP_TIMEOUT_MS = 30 * 60 * 1000;
const COMPOSE_STATE = "runtime.compose";

interface RuntimeState extends ComposeRun {
  /** Unregisters the Ctrl-C cleanup once the stack is down. */
  release: () => void;
}

const isServer = (context: VerifyContext) => context.project.backend?.architecture === "server";
const hasCompose = (context: VerifyContext) => isServer(context) && composeFile(context) !== undefined;
const started = (context: VerifyContext) => context.state.get(COMPOSE_STATE) as RuntimeState | undefined;

/** The API service, its container port and the health paths: the record's runtime section, else the Compose file. */
export function runtimeTarget(context: VerifyContext, run?: ComposeRun): { service: string; port: number; healthPaths: string[] } {
  const runtime = context.project.record?.runtime;
  const service = runtime?.service ?? DEFAULT_API_SERVICE;
  const port = runtime?.port ?? targetPorts(run?.config.services?.[service])[0] ?? DEFAULT_API_PORT;
  return { service, port, healthPaths: runtime?.healthPaths ?? DEFAULT_HEALTH_PATHS.map((item) => withApiPrefix(item, apiPrefixOf(context.project.record))) };
}

const ok = (): StepOutcome => ({ ok: true, findings: [] });
const succeeded = (result: { code: number | null; error?: string; timedOut?: boolean }) => result.code === 0 && !result.error && !result.timedOut;

async function logsTail(context: VerifyContext, run: ComposeRun, services: readonly string[]): Promise<string> {
  const result = await context.run(runCommandFor(context, run, ["logs", "--no-color", "--tail", "30", ...services]), { timeoutMs: 60_000 });
  return tail(result.output, 20);
}

/**
 * Why the stack did not start. Compose says only that a container is unhealthy
 * or has exited; the reason is in that container's last lines and in what its
 * health check answered, not in the lines of the services that are well.
 */
async function whyNotUp(context: VerifyContext, run: ComposeRun, output: string): Promise<string> {
  const failed = Object.keys(run.config.services ?? {}).filter((service) =>
    new RegExp(`(?:container \\S*-${escaped(service)}-\\d+ (?:is unhealthy|exited)|\\b${escaped(service)}-\\d+ exited with code [1-9]|service "${escaped(service)}" )`, "i").test(output));
  const parts: string[] = [];
  for (const service of failed.length ? failed : [undefined]) {
    const logs = await logsTail(context, run, service ? [service] : []);
    if (logs) parts.push(`Last log lines${service ? ` of ${service}` : ""}:\n${logs}`);
    if (!service) continue;
    const container = new RegExp(`container (\\S*-${escaped(service)}-\\d+) is unhealthy`, "i").exec(output)?.[1];
    if (!container) continue;
    const check = await context.run({ command: "docker", args: ["inspect", "--format", "{{range .State.Health.Log}}{{.Output}}{{end}}", container], cwd: context.project.root, display: `docker inspect ${container}` }, { timeoutMs: 60_000 });
    if (check.code === 0 && check.output.trim()) parts.push(`Its health check answered:\n${tail(check.output, 3)}`);
  }
  return parts.join("\n");
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const upStep: VerifyStep = {
  id: "runtime.up",
  phase: "runtime",
  title: "start with Docker Compose",
  applies: isServer,
  requires: (context) => (composeFile(context) ? [tool("docker", "to run the runtime checks (docker compose up --wait)", "--fast")] : []),
  async run(context) {
    const file = composeFile(context);
    if (!file) {
      return note(
        "verify/not-configured",
        "No Compose file (docker-compose.yml), so the runtime checks cannot start the project. Praxis 2.0 server projects include one.",
        "No action needed for a project generated by Praxis 1.x; praxiflow verify --fast skips the runtime checks.",
      );
    }
    const name = composeProjectName(context);
    const read = await readComposeConfig(context, file, name);
    if (!read.config) {
      return { ok: false, findings: [projectFinding("runtime/compose-config", `"${read.display}" failed: ${read.error}`, `Run "${read.display}" and fix the Compose file it reports.`)] };
    }
    const outside = outsideDatabases(read.config, externalDatabaseUrl(context));
    if (outside.length > 0) {
      const compose = path.relative(context.project.root, file) || file;
      return {
        ok: false,
        findings: outside.map(({ service, variable, host }) => projectFinding(
          "runtime/outside-database",
          `The "${service}" service would connect to the database at ${host} (its ${variable}), which is not part of the Compose stack. Nothing was started: verify writes only to a database it started.`,
          `Set ${variable} for "${service}" under environment in ${compose} to the stack's own PostgreSQL service (postgresql://user:password@postgres:5432/name), which also overrides a value from .env.`,
        )),
      };
    }
    const { service } = runtimeTarget(context);
    // The API's processes built from the same project (the worker, the scheduler, the
    // seed job) load the same configuration, so they get the same throwaway values.
    const values = new Map<string, string>();
    const throwaway = (key: string) => values.get(key) ?? values.set(key, throwawaySecret()).get(key)!;
    const secrets: Record<string, Record<string, string>> = {};
    for (const name of Object.keys(read.config.services ?? {}).sort()) {
      if (name !== service && !read.config.services?.[name]?.build) continue;
      const missing = missingSecrets(context, read.config, name);
      if (missing.length > 0) secrets[name] = Object.fromEntries(missing.map((key) => [key, throwaway(key)]));
    }
    const override = writeOverride(overrideYaml(read.config, secrets));
    const run: ComposeRun = { file, override, name, config: read.config };
    const down = runCommandFor(context, run, ["down", "--volumes", "--remove-orphans", "--rmi", "local"]);
    // Ctrl-C while the stack is up: take it down before exiting.
    const release = context.onInterrupt(() => {
      spawnSync(down.command, down.args, { cwd: down.cwd, stdio: "ignore" });
      removeOverride(override);
    });
    context.state.set(COMPOSE_STATE, { ...run, release } satisfies RuntimeState);
    const up = runCommandFor(context, run, ["up", "--build", "--wait", "--wait-timeout", "900"]);
    const result = await context.run(up, { timeoutMs: UP_TIMEOUT_MS });
    if (succeeded(result)) return ok();
    const detail = result.error ?? (result.timedOut ? "it did not finish in time" : tail(result.output, 15));
    const why = result.error ? "" : await whyNotUp(context, run, result.output);
    return {
      ok: false,
      findings: [projectFinding(
        "runtime/compose-up",
        `"${up.display}" failed: ${detail}${why ? `\n${why}` : ""}`,
        `Read the failing service's logs (${composeCommand(context, file, name, ["logs", service]).display}) while the stack runs: docker compose -f ${path.relative(context.project.root, file) || file} up --build. A variable the API refuses is named in its log.`,
      )],
    };
  },
};

/**
 * Runs the project's migrate or seed command on the host, against the stack's
 * PostgreSQL, or the database verify was given when the stack has none. With
 * neither it does not run: the command would find the project's own
 * DATABASE_URL, in the shell or a .env file it loads.
 */
async function runOnDatabase(context: VerifyContext, run: ComposeRun, key: "migrate" | "seed"): Promise<StepOutcome> {
  const command = hostCommand(context, key)!;
  const service = postgresService(run.config);
  const file = path.relative(context.project.root, run.file);
  let url = externalDatabaseUrl(context);
  if (service) {
    const port = await hostPort(context, run, service, 5432);
    if (port !== undefined) url = postgresUrl(run.config.services![service], port);
  }
  if (url === undefined) {
    return service
      ? noDatabase(`runtime/${key}`, `The "${service}" service publishes no port for 5432`, command.display, `Publish it in ${file} (ports: "127.0.0.1:5432:5432")`)
      : noDatabase(`runtime/${key}`, "The Compose file has no PostgreSQL service", command.display, `Add a postgres service to ${file}`);
  }
  const spec = { ...command, env: { ...command.env, ...databaseCommandEnv(context, url) } };
  const result = await context.run(spec, { timeoutMs: 10 * 60 * 1000 });
  return succeeded(result) ? ok() : hostCommandFailure(key, spec, result.error ?? tail(result.output, 15));
}

/** The hosts a connection string names, from its authority and libpq's host parameter. */
function databaseHosts(url: string): string[] {
  const authority = /^[^:]+:\/\/(?:[^@/?]*@)?([^/?]*)/.exec(url)?.[1] ?? "";
  const parameter = /[?&]host=([^&]*)/.exec(url)?.[1];
  return [...authority.split(","), ...(parameter ? decodeURIComponent(parameter).split(",") : [])]
    .map((host) => host.replace(/:\d*$/, "").replace(/^\[|\]$/g, ""))
    .filter((host) => host !== "");
}

/**
 * Services whose resolved environment names a database outside the stack: a
 * DATABASE_URL from the shell or the person's .env that the Compose file
 * passes on. Starting them would let the API, its worker or the one-shot
 * migrate service write to it.
 */
export function outsideDatabases(config: ComposeConfig, given?: string): Array<{ service: string; variable: string; host: string }> {
  const services = config.services ?? {};
  const inside = new Set(["localhost", "127.0.0.1", "::1"]);
  for (const [name, service] of Object.entries(services)) {
    for (const alias of [name, service.container_name, service.hostname]) if (alias) inside.add(alias);
    for (const network of Object.values(service.networks ?? {})) for (const alias of network?.aliases ?? []) inside.add(alias);
  }
  const found: Array<{ service: string; variable: string; host: string }> = [];
  for (const name of Object.keys(services).sort()) {
    for (const [variable, value] of Object.entries(services[name].environment ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
      if (!value || !databaseScheme(value) || value === given) continue;
      // On the host's network, localhost is the person's machine.
      const own = (host: string) => (/^(localhost|127\.0\.0\.1|::1)$/.test(host) ? services[name].network_mode !== "host" : inside.has(host));
      const host = databaseHosts(value).find((item) => !own(item));
      if (host) found.push({ service: name, variable, host });
    }
  }
  return found;
}

/** Whether the Compose file declares a service, read from its text (steps choose before anything runs). */
function declaresService(context: VerifyContext, name: string): boolean {
  const file = composeFile(context);
  if (!file) return false;
  try {
    return new RegExp(`^\\s{2,4}${name}:\\s*$`, "m").test(readFileSync(file, "utf8"));
  } catch {
    return false;
  }
}

function hostCommand(context: VerifyContext, purpose: "migrate" | "seed"): CommandSpec | undefined {
  return resolveCommand(context.project, purpose)?.spec;
}

function hostCommandFailure(key: "migrate" | "seed", spec: CommandSpec, detail: string): StepOutcome {
  return {
    ok: false,
    findings: [projectFinding(
      `runtime/${key}`,
      `"${spec.display}" failed: ${detail}`,
      `Run "${spec.display}" against the running stack and fix what it reports.${key === "migrate" ? " Never edit a migration that is already applied; add a new one." : ""}`,
    )],
  };
}

/**
 * Applies the migrations: the Compose file's one-shot migrate service when it
 * has one (as a deployment does), else the project's migrate command on the
 * host, against the stack's PostgreSQL.
 */
export const migrateStep: VerifyStep = {
  id: "runtime.migrate",
  phase: "runtime",
  title: "migrate",
  applies: (context) => hasCompose(context) && (declaresService(context, "migrate") || hostCommand(context, "migrate") !== undefined),
  needs: [upStep.id],
  async run(context) {
    const run = started(context)!;
    if (run.config.services?.migrate) {
      const spec = runCommandFor(context, run, ["run", "--rm", "migrate"]);
      const result = await context.run(spec, { timeoutMs: 10 * 60 * 1000 });
      return succeeded(result) ? ok() : hostCommandFailure("migrate", spec, result.error ?? tail(result.output, 15));
    }
    return runOnDatabase(context, run, "migrate");
  },
};

/** Loads the seed data, when the project has a seed command (the seed-data capability). */
export const seedStep: VerifyStep = {
  id: "runtime.seed",
  phase: "runtime",
  title: "seed",
  applies: (context) => hasCompose(context) && hostCommand(context, "seed") !== undefined,
  needs: [upStep.id],
  async run(context) {
    return runOnDatabase(context, started(context)!, "seed");
  },
};

/** The base URL of the API from the host, or a failing outcome saying why there is none. */
async function apiBase(context: VerifyContext, run: ComposeRun): Promise<{ base?: string; failure?: StepOutcome }> {
  const { service, port } = runtimeTarget(context, run);
  const published = await hostPort(context, run, service, port);
  if (published !== undefined) return { base: `http://127.0.0.1:${published}` };
  return {
    failure: {
      ok: false,
      findings: [projectFinding(
        "runtime/port",
        `The "${service}" service does not publish port ${port}, so its endpoints cannot be reached.`,
        `Publish it in ${path.relative(context.project.root, run.file)} (ports: "127.0.0.1:${port}:${port}"), or set runtime.service and runtime.port in ${ARCHITECTURE_FILE}.`,
      )],
    },
  };
}

const BASE_STATE = "runtime.base";

export const healthStep: VerifyStep = {
  id: "runtime.health",
  phase: "runtime",
  title: "health endpoints",
  applies: hasCompose,
  needs: [upStep.id],
  async run(context) {
    const run = started(context)!;
    const { service, healthPaths } = runtimeTarget(context, run);
    const { base, failure } = await apiBase(context, run);
    if (!base) return failure!;
    context.state.set(BASE_STATE, base);
    const findings: Finding[] = [];
    for (const healthPath of healthPaths) {
      const url = `${base}${healthPath}`;
      let response = await context.httpGet(url, 5000);
      // The API may still be binding its port right after a healthy container start.
      for (let attempt = 1; response.status === 0 && attempt < 5; attempt += 1) {
        await context.sleep(1000);
        response = await context.httpGet(url, 5000);
      }
      if (response.status !== 200) {
        findings.push(projectFinding(
          "runtime/health",
          response.status === 0
            ? `GET ${healthPath} could not connect: ${response.body}`
            : `GET ${healthPath} returned ${response.status}, expected 200.`,
          `Check the API's logs: ${composeCommand(context, run.file, run.name, ["logs", service]).display}`,
        ));
      }
    }
    return { ok: findings.length === 0, findings };
  },
};

/**
 * The capability specs (spec 7.2) for the capabilities in the record, run
 * against the started stack: the HTTP probes against the API and published
 * service ports, and Compose stop/start for the specs that check behaviour
 * while a service is down. What only the runtime harness can run is a note.
 */
export const probesStep: VerifyStep = {
  id: "runtime.probes",
  phase: "runtime",
  title: "capability probes",
  applies: hasCompose,
  needs: [healthStep.id],
  async run(context) {
    const capabilities = context.project.record?.capabilities ?? [];
    if (capabilities.length === 0) return ok();
    const run = started(context)!;
    const base = context.state.get(BASE_STATE) as string;
    const probeRun = await runCapabilityProbes(context, capabilities, {
      base,
      async published(service, port) {
        const found = await hostPort(context, run, service, port);
        return found === undefined ? undefined : `http://127.0.0.1:${found}`;
      },
      async compose(args) {
        const result = await context.run(runCommandFor(context, run, args), { timeoutMs: 5 * 60 * 1000 });
        return { ok: succeeded(result), output: result.error ?? result.output };
      },
    });
    const findings = probeFindings(probeRun, describeStack(context.project));
    return { ok: probeRun.results.every((result) => result.status !== "failed"), findings };
  },
};

export const downStep: VerifyStep = {
  id: "runtime.down",
  phase: "runtime",
  title: "tear down",
  applies: hasCompose,
  always: true,
  async run(context): Promise<StepOutcome> {
    const state = started(context);
    if (!state) return ok();
    const down = runCommandFor(context, state, ["down", "--volumes", "--remove-orphans", "--rmi", "local"]);
    const result = await context.run(down, { timeoutMs: 5 * 60 * 1000 });
    removeOverride(state.override);
    state.release();
    context.state.delete(COMPOSE_STATE);
    context.state.delete(BASE_STATE);
    if (result.code === 0 && !result.error) return ok();
    return {
      ok: false,
      findings: [projectFinding(
        "runtime/compose-down",
        `"${down.display}" failed: ${result.error ?? tail(result.output, 10)}`,
        `Remove the stack by hand: docker compose -p ${state.name} down --volumes --remove-orphans --rmi local`,
      )],
    };
  },
};

/**
 * The serverless platforms' local stacks. Both platforms now have their own
 * runtime steps (Supabase: steps/supabase.ts; Convex: runtime.convex in
 * steps/convex.ts), so this placeholder applies to no project.
 */
export const platformRuntimeStep: VerifyStep = {
  id: "runtime.platform",
  phase: "runtime",
  title: "local platform stack",
  applies: () => false,
  requires: () => [],
  run: async (context) => notAvailable(context, "Runtime checks against the local platform stack"),
};

export const RUNTIME_STEPS: readonly VerifyStep[] = [
  upStep,
  migrateStep,
  seedStep,
  healthStep,
  probesStep,
  downStep,
  platformRuntimeStep,
  supabaseFunctionsStep,
  supabaseRateLimitStep,
  supabaseIdempotencyStep,
  supabaseProbesStep,
  supabaseRuntimeStopStep,
];
