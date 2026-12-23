// Structured logging for Edge Functions: one JSON line per event, with a fixed
// schema key, the function name, the request id and the elapsed time. Values
// under sensitive keys are redacted before anything is written.

export const LOG_SCHEMA = "praxis.edge-log.v1";

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogFields = Record<string, unknown>;

export interface Logger {
  readonly fn: string;
  readonly requestId: string;
  log(level: LogLevel, event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

/** Where log lines go. Tests pass an array's push; functions use console. */
export type LogSink = (line: string, level: LogLevel) => void;

export const consoleSink: LogSink = (line, level) => {
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
};

// Keys whose values never reach a log line: credentials, personal data and
// provider payloads. Matched case-insensitively against every nested key.
const SENSITIVE_KEY =
  /(authorization|cookie|token|secret|password|passwd|api[-_]?key|apikey|service[-_]?role|signature|phone|email|body|payload|message)/i;

export const REDACTED = "[redacted]";

/** Returns a copy of `value` with every sensitive key's value replaced. */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value instanceof Error) return { name: value.name, message: value.message };
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      result[key] = SENSITIVE_KEY.test(key) ? REDACTED : redact(item, depth + 1);
    }
    return result;
  }
  return value;
}

const REQUEST_ID = /^[A-Za-z0-9._:-]{8,128}$/;

/**
 * The request id: the caller's `X-Request-ID` when it is a safe token (the
 * platform gateway or a trusted proxy sets it), otherwise a new UUID.
 */
export function requestIdFrom(request: Request): string {
  const incoming = request.headers.get("x-request-id");
  return incoming && REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID();
}

/** What an error reporter (Sentry, with the sentry capability) receives for an error log line. */
export interface ErrorReport {
  fn: string;
  event: string;
  requestId: string;
  errorName: string;
  errorMessage: string;
  /** The line's other fields, already redacted. */
  fields: LogFields;
}

export type ErrorReporter = (report: ErrorReport) => Promise<unknown> | void;

let errorReporter: ErrorReporter | undefined;

/**
 * Sends every error log line that carries an `error` to a reporter as well;
 * `undefined` turns it off. Registered once, in _shared/config.ts, when the
 * project reports errors (SENTRY_DSN). A failing reporter never fails a request.
 */
export function registerErrorReporter(reporter: ErrorReporter | undefined): void {
  errorReporter = reporter;
}

export interface LoggerOptions {
  fn: string;
  requestId: string;
  sink?: LogSink;
  now?: () => number;
}

export function createLogger(options: LoggerOptions): Logger {
  const sink = options.sink ?? consoleSink;
  const now = options.now ?? (() => performance.now());
  const started = now();
  const log = (level: LogLevel, event: string, fields: LogFields = {}) => {
    const line: LogFields = {
      schema: LOG_SCHEMA,
      ts: new Date().toISOString(),
      level,
      fn: options.fn,
      event,
      requestId: options.requestId,
      elapsedMs: Math.round(now() - started),
    };
    // Extra fields never overwrite the fixed envelope keys above.
    for (const [key, value] of Object.entries(redact(fields) as LogFields)) {
      if (!(key in line)) line[key] = value;
    }
    sink(JSON.stringify(line), level);
    const error = fields.error;
    if (level === "error" && errorReporter && error instanceof Error) {
      const { error: _error, ...rest } = redact(fields) as LogFields;
      try {
        void Promise.resolve(errorReporter({
          fn: options.fn,
          event,
          requestId: options.requestId,
          errorName: error.name,
          errorMessage: error.message,
          fields: rest,
        })).catch(() => undefined);
      } catch {
        // Reporting is best effort.
      }
    }
  };
  return {
    fn: options.fn,
    requestId: options.requestId,
    log,
    info: (event, fields) => log("info", event, fields),
    warn: (event, fields) => log("warn", event, fields),
    error: (event, fields) => log("error", event, fields),
  };
}
