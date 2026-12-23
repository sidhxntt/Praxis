// Email for Edge Functions. Delivery is live only when EMAIL_ENABLED is exactly
// "true" and the provider's variables are set (patterns 1.4, feature gates);
// otherwise the function logs what it would have sent and sends nothing.
//
//   EMAIL_PROVIDER=mailpit   the local stack's Mailpit (MAILPIT_URL), for development
//   EMAIL_PROVIDER=resend    Resend's HTTP API (RESEND_API_KEY), for production
//
// Delivery is not transactional: a job records the intent, and a retry of the
// job may send again, so a message carries an idempotency key the provider dedupes on.

import { type EnvSource, featureEnabled, optionalEnv, requireEnv } from "./config.ts";
import { HttpError } from "./http.ts";
import type { Logger } from "./observability.ts";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Stable per logical message (the job id), so a retry is not a second email. */
  idempotencyKey: string;
}

export type EmailSender = (message: EmailMessage) => Promise<"sent" | "skipped">;

export type Fetch = typeof fetch;

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkMessage(input: Record<string, unknown>): Omit<EmailMessage, "idempotencyKey"> {
  const details: Record<string, string[]> = {};
  if (typeof input.to !== "string" || !ADDRESS.test(input.to) || input.to.length > 254) {
    details.to = ["Expected an email address."];
  }
  if (typeof input.subject !== "string" || !input.subject.trim() || input.subject.length > 200) {
    details.subject = ["Expected 1 to 200 characters."];
  }
  if (typeof input.text !== "string" || !input.text.trim() || input.text.length > 20000) {
    details.text = ["Expected 1 to 20000 characters."];
  }
  if (Object.keys(details).length > 0) throw new HttpError(422, "validation_failed", "The email is invalid.", details);
  return { to: input.to as string, subject: input.subject as string, text: input.text as string };
}

/** Retries a provider call on 429 and 5xx with backoff, at most three attempts. */
async function withRetries(call: () => Promise<Response>, sleep: (ms: number) => Promise<void>): Promise<Response> {
  let response = await call();
  for (let attempt = 1; attempt < 3 && (response.status === 429 || response.status >= 500); attempt += 1) {
    await response.body?.cancel();
    await sleep(250 * 2 ** attempt);
    response = await call();
  }
  return response;
}

export interface EmailOptions {
  logger: Logger;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
}

/** The sender for this environment, from its variables. */
export function emailSender(env: EnvSource, options: EmailOptions): EmailSender {
  const provider = optionalEnv(env, "EMAIL_PROVIDER") ?? "mailpit";
  const required = provider === "resend" ? ["EMAIL_FROM", "RESEND_API_KEY"] : ["EMAIL_FROM", "MAILPIT_URL"];
  const fetcher = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  if (!featureEnabled(env, "EMAIL_ENABLED", required)) {
    return (message) => {
      options.logger.info("email_skipped", {
        reason: "EMAIL_ENABLED is not true or a variable is missing",
        subjectLength: message.subject.length,
      });
      return Promise.resolve("skipped");
    };
  }
  const from = requireEnv(env, "EMAIL_FROM");
  if (provider === "resend") {
    const key = requireEnv(env, "RESEND_API_KEY");
    return async (message) => {
      const response = await withRetries(() =>
        fetcher("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
            "idempotency-key": message.idempotencyKey,
          },
          body: JSON.stringify({ from, to: [message.to], subject: message.subject, text: message.text }),
        }), sleep);
      await response.body?.cancel();
      if (!response.ok) throw new Error(`the email provider answered ${response.status}`);
      return "sent";
    };
  }
  const url = `${requireEnv(env, "MAILPIT_URL").replace(/\/$/, "")}/api/v1/send`;
  return async (message) => {
    const response = await withRetries(() =>
      fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          From: { Email: from },
          To: [{ Email: message.to }],
          Subject: message.subject,
          Text: message.text,
          Headers: { "X-Idempotency-Key": message.idempotencyKey },
        }),
      }), sleep);
    await response.body?.cancel();
    if (!response.ok) throw new Error(`Mailpit answered ${response.status}`);
    return "sent";
  };
}
