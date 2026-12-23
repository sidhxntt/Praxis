import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * The Sentry adapter: reports unexpected server errors (5xx) and crashes to the
 * DSN in SENTRY_DSN. Without a DSN nothing is sent. The lifecycle starts it
 * before the server listens and closes it (flushing queued events) after the
 * server has drained.
 *
 * Nothing that identifies or authenticates a caller leaves the process: the
 * SDK collects no cookies, request bodies or query strings and only the
 * request headers in SAFE_HEADERS, and scrubEvent removes credentials from
 * every event before it is sent, whatever an integration attached.
 */

/** The request headers an event may carry. Everything else (Authorization, Cookie, API keys) is dropped. */
export const SAFE_HEADERS = ["accept", "content-type", "content-length", "user-agent", "x-request-id"] as const;

/** Header names removed from every event, even when an integration attached them. */
const SENSITIVE_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-auth-token",
  "x-csrf-token",
  "x-xsrf-token",
]);

/** How long stop() waits for queued events before the process exits. */
const FLUSH_TIMEOUT_MS = 2_000;

/** What an error report says about the request that failed. */
export interface FailedRequest {
  id: string;
  method: string;
  /** The path, without the query string (queries can carry tokens). */
  path: string;
  headers: Readonly<Record<string, string | string[] | undefined>>;
}

type Scrubbable = Pick<ErrorEvent, "request" | "user">;

/**
 * Removes credentials from an event: sensitive headers, cookies, query strings,
 * request bodies, the client IP and email. Sentry calls it as `beforeSend` and
 * `beforeSendTransaction`; the tests call it directly.
 */
export function scrubEvent<T extends Scrubbable>(event: T): T {
  const request = event.request;
  if (request) {
    delete request.cookies;
    delete request.data;
    delete request.query_string;
    if (typeof request.url === "string") request.url = request.url.split("?")[0];
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.has(name.toLowerCase())) delete request.headers[name];
      }
    }
  }
  if (event.user) {
    delete event.user.ip_address;
    delete event.user.email;
  }
  return event;
}

function safeHeaders(headers: FailedRequest["headers"]): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const name of SAFE_HEADERS) {
    const value = headers[name];
    if (typeof value === "string") kept[name] = value;
  }
  return kept;
}

/**
 * Reports an unexpected error from a request; src/http/middleware/error-reporting.ts
 * calls it for every 5xx. A no-op until the adapter has started with a DSN.
 */
export function reportRequestError(error: unknown, request: FailedRequest): void {
  if (!Sentry.isEnabled()) return;
  Sentry.withScope((scope) => {
    scope.setTag("request_id", request.id);
    scope.addEventProcessor((event) => {
      event.request = { method: request.method, url: request.path, headers: safeHeaders(request.headers) };
      return event;
    });
    Sentry.captureException(error);
  });
}

export interface SentryAdapter extends LifecycleComponent {
  /** Waits until queued events are sent or the timeout passes; true when the queue drained. */
  flush(timeoutMs?: number): Promise<boolean>;
}

export function createSentry(config: AppConfig["sentry"], logger: Logger): SentryAdapter {
  return {
    name: "sentry",
    async start() {
      if (!config.dsn) {
        logger.warn("SENTRY_DSN is not set: errors are logged but not reported to Sentry");
        return;
      }
      Sentry.init({
        dsn: config.dsn,
        environment: config.environment,
        // Errors only: traces come from the opentelemetry capability. The SDK patches no
        // modules at load time and registers no OpenTelemetry tracer provider.
        enableRuntimeChannelInjection: false,
        enableOpenTelemetrySetup: false,
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: { request: { allow: [...SAFE_HEADERS] }, response: false },
          httpBodies: [],
          urlQueryParams: false,
          databaseQueryData: false,
          queues: false,
          stackFrameVariables: false,
          genAI: { inputs: false, outputs: false },
          mcp: { inputs: false, outputs: false },
          graphQL: { document: false, variables: false },
        },
        beforeSend: (event) => scrubEvent(event),
        beforeSendTransaction: (event) => scrubEvent(event),
      });
      // The SDK only logs a DSN it cannot parse and then sends nothing; refuse to start instead.
      if (!Sentry.isEnabled()) throw new Error("the Sentry SDK did not accept SENTRY_DSN, so no error would be reported");
      logger.info({ environment: config.environment }, "Sentry error reporting enabled");
    },
    flush(timeoutMs = FLUSH_TIMEOUT_MS) {
      return Sentry.isEnabled() ? Sentry.flush(timeoutMs) : Promise.resolve(true);
    },
    async stop() {
      if (Sentry.isEnabled()) await Sentry.close(FLUSH_TIMEOUT_MS);
    },
  };
}
