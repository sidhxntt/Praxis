// Error reporting for Edge Functions (sentry). Every log line at level error
// that carries an error is sent to Sentry as an event, through the envelope
// endpoint, with fetch: no SDK, so nothing is added to deno.lock. Events carry
// the function, the event name and the request id, never request headers,
// cookies, bodies or tokens (observability.ts redacts the fields first).

import { HttpError } from "./http.ts";
import type { ErrorReporter } from "./observability.ts";

export interface SentryOptions {
  dsn: string;
  environment?: string;
  release?: string;
  fetch?: typeof fetch;
}

interface ParsedDsn {
  key: string;
  envelopeUrl: string;
}

/** Parses https://<key>@<host>/<project>; refuses http:// outside localhost. */
export function parseDsn(dsn: string): ParsedDsn {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    throw new HttpError(500, "misconfigured", "SENTRY_DSN is not a URL.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname.endsWith(".internal");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
    throw new HttpError(500, "misconfigured", "SENTRY_DSN must use https.");
  }
  const project = url.pathname.replace(/^\/+|\/+$/g, "");
  if (!url.username || !/^\d+$/.test(project.split("/").pop() ?? "")) {
    throw new HttpError(500, "misconfigured", "SENTRY_DSN must look like https://<key>@<host>/<project id>.");
  }
  const path = project.split("/");
  const id = path.pop();
  const prefix = path.length ? `/${path.join("/")}` : "";
  return { key: url.username, envelopeUrl: `${url.protocol}//${url.host}${prefix}/api/${id}/envelope/` };
}

/** A reporter for observability.ts: one Sentry event per error log line, fire and forget. */
export function sentryReporter(options: SentryOptions): ErrorReporter {
  const dsn = parseDsn(options.dsn);
  const fetcher = options.fetch ?? fetch;
  return (report) => {
    const eventId = crypto.randomUUID().replaceAll("-", "");
    const event = {
      event_id: eventId,
      timestamp: new Date().toISOString(),
      platform: "javascript",
      level: "error",
      environment: options.environment ?? "production",
      ...(options.release ? { release: options.release } : {}),
      tags: { fn: report.fn, event: report.event },
      extra: { requestId: report.requestId, fields: report.fields },
      exception: { values: [{ type: report.errorName, value: report.errorMessage }] },
    };
    const body = [
      JSON.stringify({ event_id: eventId, dsn: options.dsn }),
      JSON.stringify({ type: "event" }),
      JSON.stringify(event),
    ].join("\n");
    return fetcher(dsn.envelopeUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth": `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=praxis-edge/1`,
      },
      body,
      signal: AbortSignal.timeout(2000),
    }).then((response) => response.body?.cancel()).catch(() => undefined);
  };
}
