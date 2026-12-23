import { describe, expect, it } from "vitest";
import { assertProductionSafe, ConfigError, loadConfig, readListenAddress } from "../../src/config/index.js";
import { REQUIRED_TEST_ENV } from "../support/env.js";

const base = { ...REQUIRED_TEST_ENV, DATABASE_URL: "postgresql://app:app@localhost:5432/app" };
const production = { ...base, NODE_ENV: "production", CORS_ORIGIN: "https://app.example.com" };

function configError(run: () => unknown): ConfigError {
  try {
    run();
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("expected a ConfigError");
}

describe("loadConfig", () => {
  it("applies the documented defaults, treating empty values as unset", () => {
    const config = loadConfig({ ...base, PORT: "", LOG_LEVEL: "", RATE_LIMIT_MAX: "  " });
    expect(config.env).toBe("development");
    expect(config.http.port).toBe(4000);
    expect(config.http.host).toBeUndefined();
    expect(config.log.level).toBe("info");
    expect(config.http.bodyLimitBytes).toBe(1_048_576);
    expect(config.rateLimit.global).toEqual({ windowMs: 60_000, limit: 300 });
    expect(config.rateLimit.auth).toEqual({ windowMs: 900_000, limit: 20 });
    expect(config.cors.origins).toEqual([]);
    expect(config.http.trustedProxies).toBe(false);
    expect(config.idempotency.lockSeconds).toBe(35);
  });

  it("stops with the variable's name when a value is missing or invalid", () => {
    expect(configError(() => loadConfig({})).key).toBe("DATABASE_URL");
    expect(configError(() => loadConfig({})).message).toBe("Invalid configuration: DATABASE_URL is required");
    expect(configError(() => loadConfig({ DATABASE_URL: "mysql://x" })).key).toBe("DATABASE_URL");
    expect(configError(() => loadConfig({ ...base, PORT: "eighty" })).key).toBe("PORT");
    expect(configError(() => loadConfig({ ...base, PORT: "70000" })).key).toBe("PORT");
    expect(configError(() => loadConfig({ ...base, LOG_LEVEL: "loud" })).key).toBe("LOG_LEVEL");
    expect(configError(() => loadConfig({ ...base, CORS_ORIGIN: "localhost:3000" })).key).toBe("CORS_ORIGIN");
    expect(configError(() => loadConfig({ ...base, HTTP_HEADERS_TIMEOUT_MS: "40000" })).key).toBe("HTTP_HEADERS_TIMEOUT_MS");
  });

  it("accepts HTTP_ADDRESS as an alias of PORT and refuses a disagreement", () => {
    expect(loadConfig({ ...base, HTTP_ADDRESS: ":8080" }).http).toMatchObject({ port: 8080, host: undefined });
    expect(loadConfig({ ...base, HTTP_ADDRESS: "127.0.0.1:8081" }).http).toMatchObject({ port: 8081, host: "127.0.0.1" });
    expect(loadConfig({ ...base, HTTP_ADDRESS: "[::1]:8082" }).http).toMatchObject({ port: 8082, host: "::1" });
    expect(loadConfig({ ...base, PORT: "9000", HTTP_ADDRESS: ":9000" }).http.port).toBe(9000);
    expect(configError(() => loadConfig({ ...base, PORT: "9000", HTTP_ADDRESS: ":9001" })).key).toBe("HTTP_ADDRESS");
    expect(configError(() => loadConfig({ ...base, HTTP_ADDRESS: "nonsense" })).key).toBe("HTTP_ADDRESS");
    expect(readListenAddress({ HTTP_ADDRESS: ":7000" })).toEqual({ host: undefined, port: 7000 });
  });

  it("normalises CORS origins and reads trusted proxies", () => {
    const config = loadConfig({
      ...base,
      CORS_ORIGIN: "http://localhost:3000/, https://app.example.com",
      TRUSTED_PROXIES: "loopback, 10.0.0.0/8",
    });
    expect(config.cors.origins).toEqual(["http://localhost:3000", "https://app.example.com"]);
    expect(config.http.trustedProxies).toEqual(["loopback", "10.0.0.0/8"]);
    expect(loadConfig({ ...base, TRUSTED_PROXIES: "1" }).http.trustedProxies).toBe(1);
  });
});

describe("production guards", () => {
  it("accepts a safe production configuration", () => {
    expect(loadConfig(production).isProduction).toBe(true);
  });

  it("refuses * CORS", () => {
    expect(configError(() => loadConfig({ ...production, CORS_ORIGIN: "*" })).key).toBe("CORS_ORIGIN");
    expect(loadConfig({ ...base, CORS_ORIGIN: "*" }).cors.origins).toEqual(["*"]);
  });

  it("refuses debug logging", () => {
    expect(configError(() => loadConfig({ ...production, LOG_LEVEL: "debug" })).key).toBe("LOG_LEVEL");
    expect(configError(() => loadConfig({ ...production, LOG_LEVEL: "trace" })).key).toBe("LOG_LEVEL");
  });

  it("refuses values still carrying an example placeholder, naming the variable", () => {
    const error = configError(() => loadConfig({ ...production, DATABASE_URL: "postgresql://app:change-me@db:5432/app" }));
    expect(error.key).toBe("DATABASE_URL");
    expect(error.message).toContain("change-me");
    expect(error.message).not.toContain("postgresql://");
  });

  it("refuses signing keys and secrets under 32 characters", () => {
    const keys = ["JWT_SIGNING_KEY", "SESSION_SECRET"];
    expect(configError(() => assertProductionSafe({ JWT_SIGNING_KEY: "short" }, keys)).key).toBe("JWT_SIGNING_KEY");
    expect(configError(() => assertProductionSafe({ SESSION_SECRET: "x".repeat(31) }, keys)).key).toBe("SESSION_SECRET");
    expect(() => assertProductionSafe({ JWT_SIGNING_KEY: "k".repeat(32), SESSION_SECRET: "s".repeat(40) }, keys)).not.toThrow();
    expect(configError(() => assertProductionSafe({ JWT_SIGNING_KEY: "change-me-change-me-change-me-change-me" }, keys)).key).toBe(
      "JWT_SIGNING_KEY",
    );
  });

  it("allows development values outside production", () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: "postgresql://app:change-me@localhost:5432/app", LOG_LEVEL: "debug" })).not.toThrow();
  });
});
