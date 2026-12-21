import { pino, type DestinationStream, type Logger } from "pino";
import type { LogLevel } from "../config/index.js";

export type { Logger };

/**
 * Paths pino replaces with "[redacted]" wherever they appear in a log line:
 * credentials in headers, and secret-looking fields in logged objects. Add a
 * path here when a module logs an object that can carry another secret.
 */
export const REDACTED_PATHS = [
  "authorization",
  "cookie",
  "password",
  "token",
  "secret",
  "headers.authorization",
  "headers.cookie",
  'headers["set-cookie"]',
  'headers["x-api-key"]',
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'res.headers["set-cookie"]',
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.secret",
  "*.apiKey",
];

export interface LoggerOptions {
  level: LogLevel;
  service: string;
  /** Where lines go; standard output when omitted (tests pass a stream to read them). */
  destination?: DestinationStream;
}

/**
 * One JSON object per line on standard output, with an ISO timestamp, the
 * level name and the service name. Requests log through `req.log`, a child
 * logger that adds the request ID (src/http/middleware/request-id.ts).
 */
export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      level: options.level,
      base: { service: options.service },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACTED_PATHS, censor: "[redacted]" },
    },
    options.destination ?? pino.destination({ dest: 1, sync: true }),
  );
}
