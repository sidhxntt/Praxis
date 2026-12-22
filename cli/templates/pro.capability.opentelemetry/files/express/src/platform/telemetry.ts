import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { ExpressLayerType } from "@opentelemetry/instrumentation-express";
import { NodeSDK } from "@opentelemetry/sdk-node";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * OpenTelemetry tracing: every HTTP request, Prisma/PostgreSQL query and
 * outgoing call becomes a span, exported over OTLP/HTTP to the collector at
 * OTEL_EXPORTER_OTLP_ENDPOINT (ops/otel-collector.yml in Compose,
 * k8s/base/otel-collector.yaml in Kubernetes).
 *
 * Instrumentation has to patch modules before the application imports them,
 * so the SDK starts in src/instrumentation.ts, which Node loads with
 * `--import` before src/server.ts (npm start, npm run dev and the image do).
 * The lifecycle component below then owns it: it checks the SDK is running
 * and, on shutdown, flushes the spans still queued.
 */

let sdk: NodeSDK | undefined;

/** Starts the SDK once; src/instrumentation.ts calls it before anything else is imported. */
export function startTelemetry(config: AppConfig["telemetry"]): void {
  if (sdk) return;
  sdk = new NodeSDK({
    serviceName: config.serviceName,
    traceExporter: new OTLPTraceExporter({ url: `${config.endpoint}/v1/traces`, timeoutMillis: config.exportTimeoutMs }),
    // Traces only: the prometheus capability serves metrics and logs go to standard output.
    metricReaders: [],
    logRecordProcessors: [],
    instrumentations: [
      getNodeAutoInstrumentations({
        "@opentelemetry/instrumentation-http": {
          // Prometheus scrapes every 15 seconds; those requests are not worth a trace.
          ignoreIncomingRequestHook: (request) => request.url === "/metrics",
        },
        // One span per route handler, named after its template; middleware and routers
        // would add a dozen spans to every request.
        "@opentelemetry/instrumentation-express": { ignoreLayersType: [ExpressLayerType.MIDDLEWARE, ExpressLayerType.ROUTER] },
        // The express instrumentation covers Express 5's router; file system, socket and DNS
        // spans are noise for an API.
        "@opentelemetry/instrumentation-router": { enabled: false },
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
      }),
    ],
  });
  sdk.start();
}

/** True once src/instrumentation.ts has started the SDK in this process. */
export function telemetryStarted(): boolean {
  return sdk !== undefined;
}

export function createTelemetry(options: { isProduction: boolean; logger: Logger }): LifecycleComponent {
  return {
    name: "telemetry",
    async start() {
      if (sdk) return;
      const message =
        "OpenTelemetry is not running: start the API with `node --import ./dist/instrumentation.js dist/server.js` (npm start, npm run dev and the image do)";
      // Production refuses to run without traces; elsewhere (tests, a bare tsx run) it is a warning.
      if (options.isProduction) throw new Error(message);
      options.logger.warn(message);
    },
    async stop() {
      if (!sdk) return;
      // Exports the spans still queued, then stops the SDK. A collector that cannot be reached
      // loses those spans but does not fail the shutdown.
      try {
        await sdk.shutdown();
      } catch (error) {
        options.logger.warn({ err: error }, "queued spans could not be exported on shutdown");
      } finally {
        sdk = undefined;
      }
    },
  };
}
