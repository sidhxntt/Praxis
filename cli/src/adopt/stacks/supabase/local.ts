import { execFile, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { cp, writeFile } from "node:fs/promises";
import path from "node:path";
import { EnvironmentError } from "../../../cli/exitCodes";
import { EXCLUDED_SERVICES, freePorts, parseStatus, portSettings, rewriteConfigToml, SLOW_START_FIX, startedSlowly, SupabaseKeys, supabaseProjectId, useOwnAddresses, withPorts } from "../../../verify/supabase";
import { configTomlEnv, withoutUnreachableIssuers } from "../../../verify/supabaseProbes";
import type { Finding } from "../../../verify/types";
import { reason, testCommand, TEST_TIMEOUT_MS } from "../../behaviour";
import { pause, projectEnvironment, RunResult, withApplication, Workspace } from "../../sandbox";
import { finding } from "../../stack";
import { CATALOG_SQL, DatabaseRecord, parseCatalog } from "./database";
import { CONFIG, EdgeFunction, PLATFORM_ENVIRONMENT } from "./detect";
import { functionRoute } from "./state";

/*
 * A Supabase of adopt's own: the committed project copied once more, with
 * another project_id, free ports, no address of the live project in it and no
 * sign-in of the person who runs the command. Every CLI command gets that
 * folder with --workdir, and none is linked to a project, so none can reach a
 * hosted one. The stack is removed when the run ends or is interrupted.
 */

/** Everything the CLI starts but the mail catcher, which sign-up needs when it confirms an address. */
const LEFT_OUT = EXCLUDED_SERVICES.join(",");
const START_TIMEOUT_MS = 20 * 60_000;
/** Packages, and what the CLI remembers: the live project a repository may be linked to, and that one's versions. */
const LEFT_BEHIND = /[\\/](?:node_modules|supabase[\\/]\.(?:temp|branches))([\\/]|$)/;

export interface LocalStack {
  /** Applies the migrations to an empty database again. */
  reset(): Promise<Finding[]>;
  readDatabase(): Promise<DatabaseRecord>;
  /** Runs the pgTAP suites. */
  testDatabase(suites: readonly string[]): Promise<Finding[]>;
  /** Serves the functions and calls `use` with the gateway's port, once every function starts. */
  serve<T>(functions: readonly EdgeFunction[], use: (port: number) => Promise<T>): Promise<{ value: T } | { findings: Finding[] }>;
  /** Runs a behaviour test of the copy with BASE_URL set to this address. */
  test(file: string, address: string): Promise<RunResult>;
}

/** The variables of the caller that say where Docker is. */
const dockerEnvironment = (): Record<string, string> => Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => /^DOCKER_/.test(entry[0]) && entry[1] !== undefined));

/** The CLI in the project's own packages, the one on the computer, or the recorded version from npm: the same in every stage. */
export async function findCli(workspace: Workspace, copy: string, recorded: string | undefined): Promise<{ command: string[]; version: string }> {
  const versionOf = async (command: string[]) => /^v?(\d+\.\d+\.\d+\S*)/m.exec((await workspace.run([...command, "--version"], workspace.parent, projectEnvironment(dockerEnvironment()), 5 * 60_000)).output)?.[1];
  const own = path.join(copy, "node_modules", ".bin", "supabase");
  for (const command of [...(existsSync(own) ? [[own]] : []), ["supabase"]]) {
    const version = await versionOf(command);
    if (version && (recorded === undefined || version === recorded)) return { command, version };
  }
  if (recorded) {
    const command = ["npx", "--yes", `supabase@${recorded}`];
    if ((await versionOf(command)) === recorded) return { command, version: recorded };
    throw new EnvironmentError(`required tools are missing: stage 1 ran the Supabase CLI ${recorded}, and it is neither on this computer nor could npx get it. Another version starts other versions of the platform, whose answers cannot be compared. Install that one and run the command again. Nothing was changed.`);
  }
  throw new EnvironmentError("required tools are missing: adopt runs the project on a Supabase of its own, and the Supabase CLI is not installed. Install it (https://supabase.com/docs/guides/local-development/cli/getting-started) and run the command again. Nothing was changed.");
}

/** Throws when Docker does not answer: nothing about the project is wrong then. */
export async function needDocker(workspace: Workspace): Promise<void> {
  const { code, problem, output } = await workspace.tool("docker", ["info", "--format", "{{.ServerVersion}}"], 60_000);
  if (code !== 0) throw new EnvironmentError(`required tools are missing: adopt runs the project on a Supabase of its own in Docker, and Docker does not answer: ${(problem ?? output.trim().split("\n").pop()) || "no output"}\nStart Docker and run the command again. Nothing was changed.`);
}

/** config.toml for the copy: nothing in it reaches a person, a provider or another stack. */
export function stackConfig(toml: string): string {
  // Without its own mail server the emails go to the stack's mail catcher.
  const quiet = withoutUnreachableIssuers(toml, {}).replace(/^[ \t]*\[auth\.email\.smtp\][^\n]*\n(?:(?![ \t]*\[)[^\n]*(?:\n|$))*/m, "");
  return withPorts(quiet, [/^\s*\[inbucket\]/m.test(quiet) ? "inbucket" : "local_smtp"]);
}

interface StackOptions {
  copy: string;
  name: string;
  cli: readonly string[];
  /** Test values of the project's variables. */
  environment: Readonly<Record<string, string>>;
  progress(text: string): void;
}

export async function withStack<T>(workspace: Workspace, { copy, name, cli, environment, progress }: StackOptions, use: (stack: LocalStack) => Promise<T>): Promise<T | { findings: Finding[] }> {
  const directory = path.join(workspace.parent, "stack");
  await cp(copy, directory, { recursive: true, filter: (file) => !LEFT_BEHIND.test(file.slice(copy.length)) });
  const configFile = path.join(directory, CONFIG);
  useOwnAddresses(path.join(directory, "supabase"), readFileSync(configFile, "utf8"));
  const toml = stackConfig(readFileSync(configFile, "utf8"));
  const projectId = supabaseProjectId("praxis-adopt", `${name}-${randomBytes(3).toString("hex")}`);
  const rewritten = rewriteConfigToml(toml, projectId, await freePorts(portSettings(toml)));
  await writeFile(configFile, rewritten.text);
  const envFile = path.join(workspace.parent, "functions.env");
  await writeFile(envFile, Object.entries(environment).filter(([key]) => !PLATFORM_ENVIRONMENT.test(key)).map(([key, value]) => `${key}=${/['\n]/.test(value) ? JSON.stringify(value) : `'${value}'`}\n`).join(""), { mode: 0o600 });

  // config.toml's env(...): the test value where there is one, so that a function and the Auth hook that calls it agree.
  const values = Object.fromEntries(Object.entries(configTomlEnv(toml)).map(([key, value]) => [key, environment[key] ?? value]));
  const env = { ...projectEnvironment(values), ...dockerEnvironment(), DO_NOT_TRACK: "1" };
  const supabase = (args: string[], timeoutMs = 10 * 60_000) => workspace.run([...cli, ...args, "--workdir", directory], directory, env, timeoutMs);
  const remove = () => {
    const list = (what: string[]) => (spawnSync("docker", what, { encoding: "utf8" }).stdout ?? "").split("\n").filter(Boolean);
    const containers = list(["ps", "--all", "--quiet", "--filter", `label=com.supabase.cli.project=${projectId}`]);
    if (containers.length) spawnSync("docker", ["rm", "--force", "--volumes", ...containers], { stdio: "ignore" });
    for (const kind of ["volume", "network"]) {
      const names = list([kind, "ls", "--quiet", "--filter", `label=com.supabase.cli.project=${projectId}`]);
      if (names.length) spawnSync("docker", [kind, "rm", ...names], { stdio: "ignore" });
    }
  };
  workspace.onInterrupt(remove);

  const failed = (rule: string, display: string, result: RunResult, fix: string): Finding[] => (result.code === 0 ? [] : [finding(rule, `"${display}" failed: ${reason(result)}`, startedSlowly(result.output) ? SLOW_START_FIX : fix)]);
  const history = "The migrations must apply to an empty database, and config.toml must be one this CLI takes. Never edit a migration that was applied; add a new one.";
  try {
    progress("Starting a Supabase in Docker and applying the migrations (the first time, Docker downloads its images)");
    let started = await supabase(["start", "-x", LEFT_OUT], START_TIMEOUT_MS);
    if (started.code !== 0 && startedSlowly(started.output)) {
      progress("A container was not ready in time: starting the Supabase once more");
      await supabase(["stop", "--no-backup"], 5 * 60_000);
      remove();
      started = await supabase(["start", "-x", LEFT_OUT], START_TIMEOUT_MS);
    }
    const problems = failed("start", "supabase start", started, history);
    if (problems.length) return { findings: problems };
    const status = await supabase(["status", "-o", "json"], 120_000);
    const keys = parseStatus(status.output);
    if (!keys || !rewritten.api) return { findings: [finding("start", `"supabase status" did not report the stack's keys: ${reason(status)}`, "Run supabase start in the project to see what is wrong with it.")] };
    const port = rewritten.api;
    return await use({
      reset: async () => {
        progress("Applying the migrations to an empty database again");
        return failed("start", "supabase db reset", await supabase(["db", "reset"], START_TIMEOUT_MS), history);
      },
      readDatabase: () => readCatalog(`supabase_db_${projectId}`),
      testDatabase: async (suites) => {
        if (suites.length === 0) return [];
        progress("Running the pgTAP suites");
        return failed("tests", "supabase test db", await supabase(["test", "db", ...suites.map((file) => path.join(directory, file))]), "They must pass as they are. For one that cannot run here, name the others under tests.database in praxis.adoption.json, and list it under testsLeftOut.");
      },
      async serve(functions, call) {
        if (functions.length === 0) return { value: await call(port) };
        progress("Serving the Edge Functions");
        const [command, ...first] = cli;
        const served = await withApplication({ command, args: [...first, "functions", "serve", "--env-file", envFile, "--workdir", directory], cwd: directory, env }, port, async () => {
          const findings = await notStarting(`http://127.0.0.1:${port}`, functions);
          return findings.length ? { findings } : { value: await call(port) };
        });
        return served.value ?? { findings: [finding("start", `"supabase functions serve" ended: ${served.problem}. ${served.output.trim().split("\n").slice(-15).join("\n")}`, "Run it in the project to see what is wrong.")] };
      },
      test: (file, address) => workspace.run(testCommand(file), copy, projectEnvironment({ ...environment, ...testKeys(keys, port, rewritten.ports), BASE_URL: address }), TEST_TIMEOUT_MS),
    });
  } finally {
    progress("Removing the Supabase");
    await supabase(["stop", "--no-backup"], 5 * 60_000);
    remove();
  }
}

/** What a behaviour test needs to make users and data. It asks the project itself at BASE_URL, which adopt records. */
function testKeys(keys: SupabaseKeys, port: number, ports: Readonly<Record<string, number>>): Record<string, string> {
  const mail = ports["local_smtp.port"] ?? ports["inbucket.port"];
  return {
    SUPABASE_URL: `http://127.0.0.1:${port}`,
    SUPABASE_ANON_KEY: keys.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: keys.serviceRoleKey,
    ...(keys.publishableKey ? { SUPABASE_PUBLISHABLE_KEY: keys.publishableKey } : {}),
    ...(keys.secretKey ? { SUPABASE_SECRET_KEY: keys.secretKey } : {}),
    ...(mail ? { MAILPIT_URL: `http://127.0.0.1:${mail}` } : {}),
  };
}

/** Its own process, because the catalogs of a large project are more than a command's output may be here. */
function readCatalog(container: string): Promise<DatabaseRecord> {
  return new Promise((resolve, reject) => {
    const child = execFile("docker", ["exec", "--interactive", container, "psql", "--no-psqlrc", "--quiet", "--username", "supabase_admin", "--dbname", "postgres"], { maxBuffer: 512 * 1024 * 1024, encoding: "utf8" }, (error, stdout, stderr) => {
      if (error) reject(new Error(`The catalogs of the database could not be read: ${stderr.trim() || error.message}`));
      else resolve(parseCatalog(stdout));
    });
    child.stdin?.end(CATALOG_SQL);
  });
}

/** A worker of the platform that could not start, not an answer of the function. */
const BROKEN = /"code"\s*:\s*"[A-Z_]*(?:BOOT|WORKER)[A-Z_]*"/;

/** The first request to a function loads its packages. OPTIONS does nothing in most functions, and the platform asks no JWT for it. */
async function notStarting(address: string, functions: readonly EdgeFunction[]): Promise<Finding[]> {
  const ask = async (name: string) => {
    try {
      const response = await fetch(`${address}${functionRoute(name)}`, { method: "OPTIONS", signal: AbortSignal.timeout(60_000) });
      return { status: response.status, body: await response.text() };
    } catch (error) {
      return { status: 0, body: (error as Error).message };
    }
  };
  // Until the runtime itself answers, the gateway says 502 or 503 for every name.
  for (let attempt = 0; attempt < 120 && [0, 502, 503, 504].includes((await ask("praxis-adopt-is-it-up")).status); attempt += 1) await pause(1000);
  const findings: Finding[] = [];
  for (const { name, entry } of functions) {
    let answer = await ask(name);
    for (let attempt = 0; attempt < 4 && (answer.status === 0 || BROKEN.test(answer.body)); attempt += 1) {
      await pause(2000);
      answer = await ask(name);
    }
    if (answer.status === 0 || BROKEN.test(answer.body)) findings.push(finding("start", `The function ${name} does not start: ${answer.body.slice(0, 500) || "no answer"}`, `Serve it to see why: supabase functions serve ${name}. Its import map must have every package it imports, and a variable it reads while it starts needs a test value under "environment" in praxis.adoption.json.`, entry));
  }
  return findings;
}
