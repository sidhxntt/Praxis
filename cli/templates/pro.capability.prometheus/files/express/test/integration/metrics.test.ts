import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUIRED_TEST_ENV } from "../support/env.js";

/**
 * The real server process, started as `npm start` starts it (against the
 * PostgreSQL at DATABASE_URL), scraped the way Prometheus scrapes it.
 */
const root = fileURLToPath(new URL("../..", import.meta.url));
let child: ChildProcess;
let baseUrl: string;

beforeAll(async () => {
  const env: NodeJS.ProcessEnv = { ...REQUIRED_TEST_ENV, ...process.env, PORT: "0", NODE_ENV: "test", LOG_LEVEL: "info" };
  delete env.START_SERVER;
  delete env.HTTP_ADDRESS;
  child = spawn(process.execPath, ["--import", "tsx/esm", "src/server.ts"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  child.stderr!.on("data", (chunk: Buffer) => {
    output += chunk.toString("utf8");
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const lines = output
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const listening = lines.find((line) => line.msg === "listening");
    if (listening && lines.some((line) => line.msg === "started")) {
      baseUrl = `http://127.0.0.1:${String(listening.port)}`;
      return;
    }
    if (child.exitCode !== null) throw new Error(`the server exited during startup:\n${output}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`the server did not start:\n${output}`);
});

afterAll(() => {
  if (child.exitCode === null) child.kill("SIGTERM");
});

describe("Prometheus scrape of the running API", () => {
  it("serves the request counters and the Node.js process metrics the lifecycle started", async () => {
    expect((await fetch(`${baseUrl}/api/v1/health/ready`)).status).toBe(200);
    const response = await fetch(`${baseUrl}/metrics`);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/health\/ready",status="200"\} 1$/m);
    expect(text).toContain("# TYPE http_request_duration_seconds histogram");
    expect(text).toContain("process_resident_memory_bytes");
    expect(text).toContain("nodejs_eventloop_lag_seconds");
  });
});
