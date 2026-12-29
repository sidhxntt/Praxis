import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { ConfigError, DEFAULT_PORT, loadConfig } from "../../src/config/index.js";
import { assertProxyTrusted } from "../../src/config/proxy.js";
import { REQUIRED_TEST_ENV } from "../support/env.js";

const base = { ...REQUIRED_TEST_ENV, DATABASE_URL: "postgresql://app:app@localhost:5432/app" };
const production = { ...base, NODE_ENV: "production", CORS_ORIGIN: "https://app.example.com" };

// ops/ sits beside docker-compose.yml: this folder, or the workspace root above it.
const composeRoot = existsSync("docker-compose.yml") ? "." : "..";
const nginxConf = readFileSync(path.join(composeRoot, "ops/nginx.conf"), "utf8");
const compose = parse(readFileSync(path.join(composeRoot, "docker-compose.yml"), "utf8")) as {
  services: Record<string, { environment?: Record<string, string> }>;
};
/** The port the API listens on in Compose: PORT there, or the default. */
const port = compose.services.api?.environment?.PORT ?? DEFAULT_PORT;

/** nginx sizes such as 1m, 512k or 1048576, in bytes. */
function bytes(size: string): number {
  const match = /^(\d+)([kKmMgG]?)$/.exec(size);
  if (!match) throw new Error(`not an nginx size: ${size}`);
  const unit = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[match[2]!.toLowerCase() as "" | "k" | "m" | "g"];
  return Number(match[1]) * unit;
}

describe("nginx in front of the API", () => {
  it("refuses to start in production without TRUSTED_PROXIES, naming the variable", () => {
    const run = () => assertProxyTrusted(loadConfig(production));
    expect(run).toThrow(ConfigError);
    expect(run).toThrow(/TRUSTED_PROXIES/);
  });

  it("starts in production once the proxy is trusted, and in development without it", () => {
    expect(() => assertProxyTrusted(loadConfig({ ...production, TRUSTED_PROXIES: "1" }))).not.toThrow();
    expect(() => assertProxyTrusted(loadConfig({ ...production, TRUSTED_PROXIES: "10.0.0.0/8" }))).not.toThrow();
    expect(() => assertProxyTrusted(loadConfig(base))).not.toThrow();
  });

  it("proxies to the port the API listens on", () => {
    expect(nginxConf).toMatch(new RegExp(`upstream praxis_api \\{\\s*server api:${port};`));
  });

  it("refuses bodies the API would refuse, before they reach it", () => {
    const limit = /client_max_body_size (\S+);/.exec(nginxConf)?.[1];
    expect(limit, "client_max_body_size").toBeDefined();
    expect(bytes(limit!)).toBe(loadConfig(base).http.bodyLimitBytes);
  });

  it("keeps metrics private and forwards the request ID", () => {
    expect(nginxConf).toMatch(/location \/metrics \{\s*return 404;/);
    expect(nginxConf).toContain("proxy_set_header X-Request-ID $praxis_request_id;");
    expect(nginxConf).toContain("server_tokens off;");
  });
});
