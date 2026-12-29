import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUIRED_TEST_ENV } from "../support/env.js";

/**
 * The real server process with src/instrumentation.ts loaded first, as npm
 * start runs it, exporting over OTLP/HTTP to a receiver on loopback that
 * records what a collector would receive.
 */
const root = fileURLToPath(new URL("../..", import.meta.url));
const SERVICE = `telemetry-test-${process.pid}`;
let receiver: Server;
let child: ChildProcess;
let output = "";
const exports: Array<{ path: string; body: Buffer }> = [];

beforeAll(async () => {
  receiver = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      exports.push({ path: request.url ?? "", body: Buffer.concat(chunks) });
      response.setHeader("content-type", "application/x-protobuf");
      response.end();
    });
  });
  receiver.listen(0, "127.0.0.1");
  await once(receiver, "listening");
  const { port } = receiver.address() as AddressInfo;
  const env: NodeJS.ProcessEnv = {
    ...REQUIRED_TEST_ENV,
    ...process.env,
    PORT: "0",
    NODE_ENV: "test",
    LOG_LEVEL: "info",
    OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${port}`,
    OTEL_SERVICE_NAME: SERVICE,
    // Export each span at once instead of every five seconds.
    OTEL_BSP_SCHEDULE_DELAY: "100",
  };
  delete env.START_SERVER;
  delete env.HTTP_ADDRESS;
  child = spawn(process.execPath, ["--import", "tsx/esm", "--import", "./src/instrumentation.ts", "src/server.ts"], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  child.stderr!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
});

afterAll(async () => {
  if (child.exitCode === null) child.kill("SIGKILL");
  await new Promise((resolve) => receiver.close(resolve));
});

function logs(): Array<Record<string, unknown>> {
  return output
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

async function until<T>(what: string, check: () => T | undefined, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = check();
    if (value !== undefined) return value;
    if (child.exitCode !== null) throw new Error(`the server exited (${child.exitCode}) while waiting for ${what}:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`timed out waiting for ${what}:\n${output}`);
}

describe("OpenTelemetry tracing of the running API", () => {
  it("exports a span for a request, from the configured service, and flushes on SIGTERM", async () => {
    const listening = await until("the server to listen", () => {
      const lines = logs();
      const line = lines.find((item) => item.msg === "listening");
      return line && lines.some((item) => item.msg === "started") ? line : undefined;
    });
    expect(logs().some((line) => String(line.msg).includes("OpenTelemetry is not running"))).toBe(false);
    const response = await fetch(`http://127.0.0.1:${String(listening.port)}/api/v1/health/live`);
    expect(response.status).toBe(200);
    const traces = await until("a trace export naming the request", () =>
      exports.find((item) => item.path === "/v1/traces" && item.body.includes("/api/v1/health/live")),
    );
    expect(traces.body.includes(SERVICE)).toBe(true);
    const exited = once(child, "exit");
    child.kill("SIGTERM");
    const [code] = await exited;
    expect(code).toBe(0);
    expect(logs().find((line) => line.msg === "component stopped" && line.component === "telemetry")).toBeDefined();
  });
});
