import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { stripAnsi } from "../../../verify/exec";
import { tail } from "../../../verify/parse";
import { PATIENT_BACKEND } from "../../../verify/steps/convex";
import type { Finding } from "../../../verify/types";
import { reason } from "../../behaviour";
import { isEnvironmentFile } from "../../repository";
import { answers, freePort, pause, projectEnvironment, withApplication, Workspace } from "../../sandbox";
import { finding } from "../../stack";
import type { BackendFacts } from "./contract";

/*
 * The local Convex backend an adoption runs the project on: the project's own
 * Convex CLI, without an account and with no deployment of the caller's. Each
 * backend has a folder of its own beside the copy, so a new one is empty, and
 * the generated code Convex writes there can be compared with the committed.
 */

/** Left out of the backend's folder: installed again, built, or the state of another backend. */
const LEFT_OUT = new Set(["node_modules", ".git", ".convex", ".next", ".turbo"]);

export interface Addresses {
  /** Functions: queries, mutations and actions. */
  cloud: number;
  /** The routes of convex/http.ts. */
  site: number;
  adminKey: string;
}

export class LocalBackend {
  private constructor(private readonly workspace: Workspace, readonly folder: string, private readonly env: Record<string, string>) {}

  /** Makes the backend and gives it the project's schema, functions and variables, as a deployment would. */
  static async create(workspace: Workspace, copy: string, name: string, values: ReadonlyArray<[string, string]>, unset: string): Promise<{ backend: LocalBackend } | { findings: Finding[] }> {
    const folder = path.join(workspace.parent, name);
    await mkdir(folder);
    for (const entry of await readdir(copy)) {
      if (!LEFT_OUT.has(entry) && !isEnvironmentFile(entry)) await cp(path.join(copy, entry), path.join(folder, entry), { recursive: true });
    }
    // Convex writes it anew. The committed one may lack what new code imports, such as env, and the push would stop there.
    await rm(path.join(folder, "convex", "_generated"), { recursive: true, force: true });
    await symlink(path.join(copy, "node_modules"), path.join(folder, "node_modules"), "dir");
    const home = await homeFolder(workspace);
    const backend = new LocalBackend(workspace, folder, projectEnvironment({ ...PATIENT_BACKEND, CONVEX_AGENT_MODE: "anonymous", HOME: home, USERPROFILE: home }));
    // The CLI starts the backend as a process of its own.
    workspace.onInterrupt(() => backend.stop());

    const problem = (rule: string, message: string, fix: string) => ({ findings: [finding(rule, message, fix)] });
    if (!existsSync(path.join(folder, backend.command[0]))) return problem("backend", "The convex package is not installed after the project's own install.", "List convex under dependencies in package.json.");
    // The first push only makes the backend: a variable auth.config.ts reads is not set yet.
    const made = await backend.convex(["dev", "--once", ...backend.quiet, "--local-cloud-port", String(await freePort()), "--local-site-port", String(await freePort())]);
    if (!existsSync(path.join(folder, ".convex", "local", "default", "config.json"))) {
      return problem("backend", `The Convex CLI did not start a local backend: ${reason(made)}`, "Run CONVEX_AGENT_MODE=anonymous npx convex dev --once in a fresh clone and correct what it reports. The first time, it downloads the backend.");
    }
    if (values.length) {
      const file = path.join(folder, ".env.praxis-adopt");
      await writeFile(file, values.map(([key, value]) => `${key}=${quoted(value)}\n`).join(""));
      const set = await backend.convex(["env", "set", "--from-file", file]);
      if (set.code !== 0) return problem("environment", `The local backend did not take the variables: ${reason(set)}`, 'Correct the test values under "environment" in praxis.adoption.json.');
    }
    const push = await backend.convex(["dev", "--once", ...backend.quiet]);
    if (push.code !== 0) return problem("push", `A local Convex backend refused the project:\n${tail(push.output, 20)}`, /timed out \(maximum duration/.test(push.output) ? "This machine may be too busy to load the code in time: run praxiflow adopt --next again. If it stays so, look for work the code does while it loads, outside its functions." : `Correct what it names.${unset}`);
    return { backend };
  }

  private readonly command = [path.join("node_modules", ".bin", process.platform === "win32" ? "convex.cmd" : "convex")];
  private readonly quiet = ["--typecheck", "disable", "--tail-logs", "disable"];

  private convex(args: string[]) {
    return this.workspace.run([path.join(this.folder, this.command[0]), ...args], this.folder, this.env, 10 * 60_000);
  }

  private stop(): void {
    if (process.platform !== "win32") spawnSync("pkill", ["-f", `convex-local-backend.*${this.folder}`], { stdio: "ignore" });
  }

  /** Serves it while `use` runs. */
  async serve<T>(use: (addresses: Addresses) => Promise<T>): Promise<{ value: T } | { findings: Finding[] }> {
    const { ports, adminKey } = JSON.parse(await readFile(path.join(this.folder, ".convex", "local", "default", "config.json"), "utf8")) as { ports: { cloud: number; site: number }; adminKey: string };
    // The command goes on for as long as it is watched, and pushes the project once more first: its log says when that is done.
    const log = path.join(this.folder, ".praxis-adopt.log");
    const said = async () => stripAnsi(await readFile(log, "utf8").catch(() => ""));
    try {
      const { value, problem } = await withApplication({ command: `"${path.join(this.folder, this.command[0])}" ${["dev", ...this.quiet].join(" ")} > "${log}" 2>&1`, cwd: this.folder, env: this.env }, ports.cloud, async () => {
        for (let attempt = 0; attempt < 600 && !(/functions ready/.test(await said()) && (await answers(ports.site))); attempt += 1) await pause(100);
        return { value: await use({ ...ports, adminKey }) };
      });
      return value ?? { findings: [finding("backend", `The local Convex backend did not start: ${problem}.\n${tail(await said(), 15)}`, "Run praxiflow adopt --next again. If it stays so, run npx convex dev in a fresh clone and correct what it reports.")] };
    } finally {
      this.stop();
    }
  }
}

/** A home without the caller's Convex sign-in or older local deployments, with the backends that were downloaded before. */
async function homeFolder(workspace: Workspace): Promise<string> {
  const home = path.join(workspace.parent, "praxis-home");
  if (existsSync(home)) return home;
  const cache = path.join(os.homedir(), ".cache");
  await mkdir(cache, { recursive: true });
  await mkdir(home);
  await symlink(cache, path.join(home, ".cache"), "dir");
  return home;
}

/** A value of a .env file, whatever is in it. */
function quoted(value: string): string {
  const quote = ["'", "`", '"'].find((item) => !value.includes(item));
  return quote ? `${quote}${value}${quote}` : JSON.stringify(value);
}

/* ------------------------------------------------- what the backend has */

/** Asks the backend for its functions, routes, tables and scheduled jobs, as they came out of the code. */
export async function readFacts({ cloud, adminKey }: Addresses): Promise<BackendFacts> {
  const ask = async (name: string, args: unknown): Promise<any> => {
    const response = await fetch(`http://127.0.0.1:${cloud}/api/query`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Convex ${adminKey}` },
      body: JSON.stringify({ path: name, args, format: "json" }),
    });
    const body = await response.json() as { status?: string; value?: unknown; errorMessage?: string };
    if (body.status !== "success") throw new Error(`The local Convex backend did not answer ${name}: ${body.errorMessage ?? response.status}`);
    return body.value;
  };
  type Listed = { functionType: string; identifier: string; visibility: { kind: string }; args: unknown; returns: unknown; method: string; path: string };
  const listed: Listed[] = [];
  for (let cursor: string | null = null, done = false; !done;) {
    // A backend from before the paged list gives all of it at once.
    const page: { page: Listed[]; isDone: boolean; continueCursor: string } = await ask("_system/cli/modules:paginatedApiSpec", { paginationOpts: { cursor, numItems: 50 } })
      .catch(async () => ({ page: await ask("_system/cli/modules:apiSpec", {}) as Listed[], isDone: true, continueCursor: "" }));
    listed.push(...page.page);
    [cursor, done] = [page.continueCursor, page.isDone];
  }
  const parsed = (value: unknown) => (typeof value === "string" ? JSON.parse(value) as unknown : value);
  const facts: BackendFacts = { functions: {}, routes: [], tables: {}, crons: {} };
  for (const item of listed) {
    if (item.functionType === "HttpAction") facts.routes.push(`${item.method} ${item.path.replace(/\*$/, "*path")}`);
    else facts.functions[item.identifier.replace(/\.js:/, ":")] = { kind: item.functionType.toLowerCase(), visibility: item.visibility.kind, args: parsed(item.args), returns: parsed(item.returns) };
  }
  const { active } = await ask("_system/frontend/getSchemas:default", { componentId: null }) as { active?: string };
  const schema = JSON.parse(active ?? '{"tables":[]}') as { tables: Array<Record<string, unknown> & { tableName: string; documentType: unknown }>; schemaValidation?: boolean };
  for (const { tableName, documentType, ...rest } of schema.tables) {
    const indexes = Object.entries(rest).flatMap(([kind, list]) => (Array.isArray(list) ? list as Array<{ indexDescriptor: string }> : []).map(({ indexDescriptor, ...index }): [string, unknown] => [indexDescriptor, { kind, ...index }]));
    facts.tables[tableName] = { document: documentType, indexes: Object.fromEntries(indexes) };
  }
  if (schema.schemaValidation === false) facts.unvalidated = true;
  for (const job of await ask("_system/frontend/listCronJobs:default", { componentId: null }) as Array<{ name: string; cronSpec: { cronSchedule: unknown; udfPath: string; udfArgs: string } }>) {
    facts.crons[job.name] = { schedule: job.cronSpec.cronSchedule, runs: job.cronSpec.udfPath.replace(/\.js:/, ":"), args: JSON.parse(Buffer.from(job.cronSpec.udfArgs, "base64").toString("utf8")) };
  }
  return facts;
}

/* ------------------------------------------------ one address for the tests */

/** The header a behaviour test names its caller with: {"subject":"ann"}. */
export const IDENTITY = "x-test-identity";
const FUNCTIONS = /^\/api\/(run\/|query$|mutation$|action$|storage\/)/;
/** What the tests see when a function throws: the HTTP API says 200 and has the error in the body, so nothing would tell the two apart. */
export const FAILED = 560;

/**
 * Functions and HTTP routes under one address. A request may name its caller
 * in a header, which the backend then takes for a signed-in user: no login
 * provider can be reached from here, and the project's own check of who calls
 * runs all the same.
 */
export async function withOneAddress<T>({ cloud, site, adminKey }: Addresses, use: (port: number) => Promise<T>): Promise<T> {
  const server = http.createServer((request, response) => {
    const target = (request.url ?? "/").replace(/[?#].*$/, "");
    const isFunction = FUNCTIONS.test(target);
    const { [IDENTITY]: caller, ...headers } = request.headers;
    if (typeof caller === "string") {
      try {
        const identity = { issuer: "https://login.praxis-adopt.invalid", ...JSON.parse(caller) as object };
        headers.authorization = `Convex ${adminKey}:${Buffer.from(JSON.stringify(identity)).toString("base64")}`;
      } catch {
        response.writeHead(400).end(`${IDENTITY} must be JSON, such as {"subject":"ann"}`);
        return;
      }
    }
    const forward = http.request({ host: "127.0.0.1", port: isFunction ? cloud : site, method: request.method, path: request.url, headers }, (answer) => {
      if (!isFunction) {
        response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
        answer.pipe(response);
        return;
      }
      const chunks: Buffer[] = [];
      answer.on("data", (chunk: Buffer) => chunks.push(chunk));
      answer.on("end", () => {
        const body = Buffer.concat(chunks);
        const failed = answer.statusCode === 200 && target.startsWith("/api/run/") && /^\s*\{\s*"status"\s*:\s*"error"/.test(body.subarray(0, 100).toString("utf8"));
        response.writeHead(failed ? FAILED : answer.statusCode ?? 502, answer.rawHeaders);
        response.end(body);
      });
    });
    forward.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    request.pipe(forward);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    return await use((server.address() as AddressInfo).port);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
