import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { REQUIRED_TEST_ENV } from "../support/env.js";

const root = fileURLToPath(new URL("../..", import.meta.url));
let child: ChildProcess | undefined;

afterEach(() => {
  if (child && child.exitCode === null) child.kill("SIGKILL");
});

/** Starts src/server.ts as a real process on a free port and waits until it listens. */
async function startServer(): Promise<{ port: number; process: ChildProcess; logs: () => Array<Record<string, unknown>> }> {
  const env: NodeJS.ProcessEnv = {
    ...REQUIRED_TEST_ENV,
    ...process.env,
    PORT: "0",
    NODE_ENV: "test",
    LOG_LEVEL: "info",
    SHUTDOWN_DRAIN_TIMEOUT_MS: "10000",
  };
  delete env.START_SERVER;
  delete env.HTTP_ADDRESS;
  child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  child.stderr!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  const logs = () =>
    output
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line) as Record<string, unknown>);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const listening = logs().find((line) => line.msg === "listening");
    if (listening && logs().some((line) => line.msg === "started")) return { port: Number(listening.port), process: child, logs };
    if (child.exitCode !== null) throw new Error(`the server exited during startup:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`the server did not start:\n${output}`);
}

describe("graceful shutdown of the real server (SIGTERM)", () => {
  it("stops accepting, drains the in-flight request, stops adapters once and exits 0", async () => {
    const server = await startServer();
    const ready = await fetch(`http://127.0.0.1:${server.port}/api/v1/health/ready`);
    expect(ready.status).toBe(200);

    // An in-flight request: its body arrives in two halves, with SIGTERM in between.
    const body = JSON.stringify({ note: "x".repeat(2_000) });
    const inFlight = request({
      host: "127.0.0.1",
      port: server.port,
      method: "POST",
      path: "/api/v1/drain-check",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
      agent: false,
    });
    const answered = once(inFlight, "response");
    inFlight.write(body.slice(0, 1_000));
    await new Promise((resolve) => setTimeout(resolve, 200));

    const exited = once(server.process, "exit");
    server.process.kill("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 300));
    server.process.kill("SIGTERM"); // A second signal must not run shutdown again.
    await new Promise((resolve) => setTimeout(resolve, 300));

    // Draining: still running, no longer accepting new connections.
    expect(server.process.exitCode).toBeNull();
    await expect(fetch(`http://127.0.0.1:${server.port}/api/v1/health/live`)).rejects.toThrow();

    inFlight.end(body.slice(1_000));
    const [response] = (await answered) as [import("node:http").IncomingMessage];
    let text = "";
    for await (const chunk of response) text += String(chunk);
    expect(response.statusCode).toBe(404);
    expect(JSON.parse(text).error.code).toBe("route_not_found");

    const [code] = await exited;
    expect(code).toBe(0);
    const messages = server.logs().map((line) => line.msg);
    expect(messages.filter((message) => message === "shutdown started")).toHaveLength(1);
    expect(messages).toContain("shutdown already in progress");
    const order = ["shutdown started", "shutdown step finished", "component stopped", "shutdown finished"].map((message) =>
      messages.indexOf(message),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(server.logs().find((line) => line.msg === "shutdown finished")).toMatchObject({ exitCode: 0 });
  });

  it("refuses to start with an invalid configuration and names the variable", async () => {
    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: "", NODE_ENV: "test" };
    delete env.START_SERVER;
    child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr!.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    const [code] = await once(child, "exit");
    expect(code).toBe(1);
    expect(stderr).toContain("Invalid configuration: DATABASE_URL is required");
  });
});
