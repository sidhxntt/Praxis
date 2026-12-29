import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { DEFAULT_PORT } from "../../src/config/index.js";

// ops/ sits beside docker-compose.yml: this folder, or the workspace root above it.
const composeRoot = existsSync("docker-compose.yml") ? "." : "..";
const read = (file: string) => parse(readFileSync(path.join(composeRoot, file), "utf8")) as Record<string, unknown>;

interface ScrapeConfig {
  job_name: string;
  metrics_path?: string;
  params?: { module?: string[] };
  static_configs?: { targets: string[] }[];
}

const prometheus = read("ops/prometheus/prometheus.yml") as { scrape_configs: ScrapeConfig[] };
const blackbox = read("ops/blackbox.yml") as { modules: Record<string, { prober: string; http?: { valid_status_codes?: number[] } }> };
const compose = read("docker-compose.yml") as { services: Record<string, { environment?: Record<string, string> }> };
/** The port the API listens on in Compose: PORT there, or the default. */
const port = compose.services.api?.environment?.PORT ?? DEFAULT_PORT;
const openapi = parse(readFileSync("openapi/openapi.yaml", "utf8")) as { paths: Record<string, unknown> };

describe("synthetic monitoring", () => {
  const job = prometheus.scrape_configs.find((config) => config.job_name === "blackbox-http");

  it("has Prometheus run the blackbox check through the exporter", () => {
    expect(job?.metrics_path).toBe("/probe");
    const module = job?.params?.module?.[0];
    expect(module && blackbox.modules[module]?.prober).toBe("http");
    expect(blackbox.modules[module!]?.http?.valid_status_codes).toEqual([200]);
  });

  it("checks the API's live probe on the port it listens on", () => {
    const targets = job?.static_configs?.flatMap((config) => config.targets) ?? [];
    expect(targets).toContain(`http://api:${port}/api/v1/health/live`);
    for (const target of targets.filter((url) => url.startsWith("http://api:"))) {
      expect(openapi.paths[new URL(target).pathname], `${target} in openapi/openapi.yaml`).toBeDefined();
    }
  });
});
