// Error reporting to Sentry (sentry) from actions and HTTP actions, the
// functions that may call the network. Queries and mutations cannot fetch:
// their unexpected errors surface in the action or HTTP action that called
// them, or in Convex's own logs (dashboard Logs, log streams).
//
// It speaks Sentry's envelope protocol over fetch, so no SDK runs in the
// Convex runtime. It sends the error's type and message, the function name
// and the environment: never arguments, tokens, user ids or request bodies.
// Off unless SENTRY_DSN is set on the deployment.
//
//   return await captureErrors("orders.charge", async () => { ... });
import { optionalEnv } from "./config";
import { asAppError } from "./errors";
import { logEvent } from "./observability";

type Dsn = { endpoint: string; publicKey: string };

/** The envelope endpoint and key of a DSN such as https://<key>@o1.ingest.sentry.io/<project>. */
export function parseDsn(dsn: string): Dsn | null {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  const project = url.pathname.split("/").filter(Boolean).pop();
  if (!url.username || !project || !/^\d+$/.test(project)) return null;
  const prefix = url.pathname.slice(0, url.pathname.lastIndexOf(`/${project}`));
  return { endpoint: `${url.protocol}//${url.host}${prefix}/api/${project}/envelope/`, publicKey: decodeURIComponent(url.username) };
}

function eventId(): string {
  return crypto.randomUUID().replace(/-/g, "");
}

/** Sends one error to Sentry; returns whether it was accepted. Never throws. */
export async function captureException(
  error: unknown,
  context: { fn: string },
  deps: { fetch: typeof fetch } = { fetch },
): Promise<boolean> {
  const dsn = optionalEnv("SENTRY_DSN");
  const target = dsn ? parseDsn(dsn) : null;
  if (!target) return false;
  const id = eventId();
  const now = new Date();
  const event = {
    event_id: id,
    timestamp: now.getTime() / 1000,
    platform: "javascript",
    level: "error",
    environment: optionalEnv("SENTRY_ENVIRONMENT") ?? "development",
    tags: { fn: context.fn, runtime: "convex" },
    exception: {
      values: [{ type: error instanceof Error ? error.name : typeof error, value: error instanceof Error ? error.message : String(error) }],
    },
  };
  const body = [JSON.stringify({ event_id: id, sent_at: now.toISOString() }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
  try {
    const response = await deps.fetch(target.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-sentry-envelope",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=praxis-convex/1.0, sentry_key=${target.publicKey}`,
      },
      body,
    });
    return response.ok;
  } catch {
    logEvent({ fn: context.fn, event: "sentry_unreachable", requestId: null, elapsedMs: null });
    return false;
  }
}

/**
 * Runs an action's or HTTP action's work and reports an unexpected error
 * (anything but an AppError below 500) before re-throwing it unchanged.
 */
export async function captureErrors<T>(fn: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const known = asAppError(error);
    if (!known || known.status >= 500) await captureException(error, { fn });
    throw error;
  }
}
