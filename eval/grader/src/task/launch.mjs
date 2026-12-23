// Starting the application under test, from a launch descriptor the arm
// provides. The grader knows nothing about how the project is built: it runs
// the steps it is given, starts the process, and waits until the port answers.

import { createWriteStream, mkdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { IMAGES, docker, removeContainers, removeNetwork, startPostgres } from "../lib/docker.mjs";
import { run, sleep } from "../lib/exec.mjs";

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

export function fillValues(value, values) {
  if (typeof value === "string") return value.replace(PLACEHOLDER, (whole, key) => (key in values ? String(values[key]) : whole));
  if (Array.isArray(value)) return value.map((item) => fillValues(item, values));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, fillValues(item, values)]));
  return value;
}

/** True as soon as the port answers HTTP at all, whatever the status. */
async function answers(url, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return { ok: true, status: response.status };
  } catch (error) {
    return { ok: false, error: error?.message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Prepares and starts one application.
 *
 * @param {{ repo: string, launch: object, port: number, prefix: string, workDir: string, env?: Record<string,string>, log?: (message: string) => void }} options
 * @returns {Promise<{ ok: boolean, baseUrl: string, steps: object[], stop: () => Promise<object>, logFile: string, reason?: string }>}
 */
export async function startApplication(options) {
  const { repo, launch, port, prefix, workDir } = options;
  const log = options.log ?? (() => {});
  const cleanup = [];
  const steps = [];
  const values = {
    port: String(port),
    secret: randomBytes(24).toString("hex"),
    databaseUrl: "",
  };

  const stopAll = async () => {
    for (const task of cleanup.reverse()) {
      try {
        await task();
      } catch (error) {
        log(`cleanup: ${error?.message ?? error}`);
      }
    }
    cleanup.length = 0;
  };

  try {
    if (launch.database?.kind === "postgres") {
      const name = `${prefix}-postgres`;
      const network = `${prefix}-net`;
      const databasePort = port + 1;
      await removeContainers([name]);
      // A network of its own: the default bridge takes no aliases.
      await docker(["network", "create", network], { timeoutMs: 60_000 });
      cleanup.push(() => removeNetwork(network));
      log(`starting PostgreSQL on 127.0.0.1:${databasePort}`);
      const started = await startPostgres({
        name,
        network,
        alias: "postgres",
        user: "app",
        password: "app",
        database: "app",
        hostPort: databasePort,
      });
      cleanup.push(() => removeContainers([name]));
      if (!started.ok) return { ok: false, reason: `infrastructure: PostgreSQL did not start (${started.error || "the Docker daemon did not answer"})`, steps, baseUrl: "", stop: stopAll, logFile: "" };
      values.databaseUrl = `postgresql://app:app@127.0.0.1:${databasePort}/app`;
      steps.push({ name: "postgres", ok: true, image: IMAGES.postgres });
    }

    const env = { ...fillValues(launch.env ?? {}, values), ...(options.env ?? {}) };

    for (const step of launch.steps ?? []) {
      const command = fillValues(step.command, values);
      log(`${step.name}: ${command.join(" ")}`);
      const result = await run(command[0], command.slice(1), {
        cwd: repo,
        env,
        timeoutMs: (step.timeoutSeconds ?? 600) * 1000,
      });
      steps.push({ name: step.name, ok: result.code === 0, code: result.code, durationMs: result.durationMs, output: result.code === 0 ? "" : `${result.stdout}\n${result.stderr}`.trim().slice(-4000) });
      if (result.code !== 0 && step.optional !== true) {
        return { ok: false, reason: `${step.name} failed with exit code ${result.code}`, steps, baseUrl: "", stop: stopAll, logFile: "" };
      }
    }

    mkdirSync(workDir, { recursive: true });
    const logFile = join(workDir, "application.log");
    const output = createWriteStream(logFile);
    const command = fillValues(launch.start.command, values);
    log(`start: ${command.join(" ")}`);
    const child = spawn(command[0], command.slice(1), { cwd: repo, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.pipe(output);
    child.stderr.pipe(output);
    let exited = null;
    child.on("exit", (code, signal) => { exited = { code, signal }; });
    cleanup.push(async () => {
      if (exited) return;
      child.kill("SIGTERM");
      for (let waited = 0; waited < 20 && !exited; waited += 1) await sleep(250);
      if (!exited) child.kill("SIGKILL");
    });

    const baseUrl = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + (launch.readyTimeoutSeconds ?? 120) * 1000;
    for (;;) {
      if (exited) {
        return { ok: false, reason: `the application exited with code ${exited.code} before it answered`, steps, baseUrl, stop: stopAll, logFile };
      }
      const probe = await answers(`${baseUrl}${launch.healthPath ?? "/"}`);
      if (probe.ok) {
        steps.push({ name: "start", ok: true, status: probe.status });
        break;
      }
      if (Date.now() >= deadline) {
        return { ok: false, reason: `the application did not answer on ${baseUrl} within ${launch.readyTimeoutSeconds ?? 120} s`, steps, baseUrl, stop: stopAll, logFile };
      }
      await sleep(500);
    }

    return { ok: true, baseUrl, steps, stop: stopAll, logFile, values: { port: values.port } };
  } catch (error) {
    await stopAll();
    return { ok: false, reason: error?.message ?? String(error), steps, baseUrl: "", stop: async () => {}, logFile: "" };
  }
}

/** Removes anything left over from an earlier run with the same prefix. */
export async function tidy(prefix) {
  const listed = await docker(["ps", "--all", "--quiet", "--filter", `name=${prefix}`], { timeoutMs: 30_000 });
  const names = listed.stdout.split("\n").filter((line) => line.trim() !== "");
  if (names.length > 0) await removeContainers(names);
  return names.length;
}
