import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { DEFAULT_PORT } from "../../src/config/index.js";

// ops/ and docker-compose.yml sit together: this folder, or the workspace root above it.
const composeRoot = existsSync("docker-compose.yml") ? "." : "..";
// A project's own formatter may write it with single quotes.
const script = readFileSync(path.join(composeRoot, "ops/load/k6.js"), "utf8").replace(/'/g, '"');
const compose = parse(readFileSync(path.join(composeRoot, "docker-compose.yml"), "utf8")) as {
  services: Record<string, { profiles?: string[]; environment?: Record<string, string>; volumes?: string[] }>;
};
/** The port the API listens on in Compose: PORT there, or the default. */
const port = compose.services.api?.environment?.PORT ?? DEFAULT_PORT;
const openapi = parse(readFileSync("openapi/openapi.yaml", "utf8")) as { paths: Record<string, Record<string, unknown>> };

/** The { method, path } of every step in the script's SCENARIO. */
const steps = [...script.matchAll(/method: "([A-Z]+)", path: "([^"]+)"/g)].map((match) => ({ method: match[1]!, path: match[2]! }));

describe("the load test (ops/load/k6.js)", () => {
  it("calls only routes the API contract describes", () => {
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(openapi.paths[step.path]?.[step.method.toLowerCase()], `${step.method} ${step.path} in openapi/openapi.yaml`).toBeDefined();
    }
  });

  it("fails the run on errors, slow responses and failed checks", () => {
    expect(script).toContain('http_req_failed: ["rate<0.01"]');
    expect(script).toMatch(/http_req_duration: \["p\(95\)<\d+"\]/);
    expect(script).toContain('checks: ["rate>0.99"]');
  });

  it("runs as a Compose tool against the API's port", () => {
    const service = compose.services["load-test"];
    expect(service?.profiles).toEqual(["tools"]);
    expect(service?.environment?.TARGET_URL).toBe(`http://api:${port}`);
    expect(service?.volumes).toContain("./ops/load/k6.js:/scripts/k6.js:ro");
  });
});
