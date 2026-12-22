import { trace } from "@opentelemetry/api";
import { describe, expect, it } from "vitest";
import { ConfigError } from "../../src/config/index.js";
import { createTelemetry, startTelemetry, telemetryStarted } from "../../src/platform/telemetry.js";
import { captureLogger, testConfig } from "../support/app.js";

// test/support/env.ts sets an endpoint for every test; blank means "not set".
const production = { NODE_ENV: "production", LOG_LEVEL: "info", OTEL_EXPORTER_OTLP_ENDPOINT: "" };

describe("OpenTelemetry configuration", () => {
  it("exports to the local collector by default, as the project's service", () => {
    expect(testConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "" }).telemetry).toMatchObject({
      endpoint: "http://localhost:4318",
      serviceName: "{{projectName}}",
    });
    expect(testConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-collector:4318/", OTEL_SERVICE_NAME: "orders" }).telemetry).toMatchObject(
      { endpoint: "http://otel-collector:4318", serviceName: "orders" },
    );
  });

  it("keeps span export within the shutdown task timeout", () => {
    expect(testConfig({ SHUTDOWN_TASK_TIMEOUT_MS: "5000" }).telemetry.exportTimeoutMs).toBe(4_000);
  });

  it("refuses an endpoint that is not an http(s) URL", () => {
    expect(() => testConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "otel-collector:4318" })).toThrow(ConfigError);
    expect(() => testConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: "otel-collector:4318" })).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT/);
  });

  it("requires an explicit endpoint in production and refuses debug diagnostics there", () => {
    expect(() => testConfig(production)).toThrow(/OTEL_EXPORTER_OTLP_ENDPOINT is required in production/);
    const endpoint = { ...production, OTEL_EXPORTER_OTLP_ENDPOINT: "http://otel-collector:4318" };
    expect(testConfig(endpoint).telemetry.endpoint).toBe("http://otel-collector:4318");
    expect(() => testConfig({ ...endpoint, OTEL_LOG_LEVEL: "debug" })).toThrow(/OTEL_LOG_LEVEL/);
  });
});

describe("the telemetry lifecycle component", () => {
  it("warns outside production when src/instrumentation.ts did not start the SDK", async () => {
    expect(telemetryStarted()).toBe(false);
    const { logger, lines } = captureLogger();
    await createTelemetry({ isProduction: false, logger }).start!();
    expect(lines().some((line) => String(line.msg).includes("OpenTelemetry is not running"))).toBe(true);
  });

  it("refuses to start in production without the SDK", async () => {
    const { logger } = captureLogger();
    await expect(createTelemetry({ isProduction: true, logger }).start!()).rejects.toThrow(/--import \.\/dist\/instrumentation\.js/);
  });

  it("stops cleanly when the collector cannot be reached", async () => {
    const { logger, lines } = captureLogger();
    startTelemetry({ endpoint: "http://127.0.0.1:1", serviceName: "telemetry-unit-test", exportTimeoutMs: 1_000 });
    expect(telemetryStarted()).toBe(true);
    const component = createTelemetry({ isProduction: true, logger });
    await component.start!();
    trace.getTracer("test").startSpan("queued span").end();
    await expect(component.stop!()).resolves.toBeUndefined();
    expect(telemetryStarted()).toBe(false);
    expect(lines().every((line) => line.level !== "error")).toBe(true);
  });
});
