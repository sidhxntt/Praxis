// Email (email-tasks): the row records the intent, the scheduler hands it to
// an internal action, the action calls the email provider and records the
// outcome on the same row by its id. A retry works on that id and is safe.
// The only file of this feature that uses ctx.db; the provider call takes an
// injected fetch, so tests stub it.
//
// The provider is any HTTP email API that takes { from, to, subject, text }
// as JSON with a bearer key and answers { id } (Resend's POST /emails does;
// set EMAIL_PROVIDER_URL for another). Delivery is live only when
// EMAIL_ENABLED is exactly "true" and every EMAIL_* variable is set;
// otherwise the action logs that it skipped and sends nothing.
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { featureEnabled, limits, requireEnv } from "../_shared/config";
import { AppError, notFound, validationFailed, type ErrorDetails } from "../_shared/errors";
import { logEvent } from "../_shared/observability";
import { enforceRateLimit } from "../_shared/rateLimit";

export const emailStatus = v.union(v.literal("queued"), v.literal("sent"), v.literal("skipped"), v.literal("failed"));
export type EmailStatus = Infer<typeof emailStatus>;

/** What the sender sees of a message (never the body after it is queued). */
export const emailView = v.object({
  id: v.id("emailMessages"),
  to: v.string(),
  subject: v.string(),
  status: emailStatus,
  attempts: v.number(),
  createdAt: v.number(),
  updatedAt: v.number(),
});
export type EmailView = Infer<typeof emailView>;

export const deliveryInput = v.object({ to: v.string(), subject: v.string(), text: v.string() });
export type DeliveryInput = Infer<typeof deliveryInput>;

function toView(message: Doc<"emailMessages">): EmailView {
  return {
    id: message._id,
    to: message.to,
    subject: message.subject,
    status: message.status,
    attempts: message.attempts,
    createdAt: message._creationTime,
    updatedAt: message.updatedAt,
  };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(input: DeliveryInput): DeliveryInput {
  const details: ErrorDetails = {};
  const to = input.to.trim();
  const subject = input.subject.trim();
  if (!EMAIL.test(to) || to.length > 320) details.to = ["Use an email address."];
  if (!subject) details.subject = ["Enter a subject."];
  else if (subject.length > limits.email.subjectMaxLength) details.subject = [`Use at most ${limits.email.subjectMaxLength} characters.`];
  if (input.text.length > limits.email.textMaxLength) details.text = [`Use at most ${limits.email.textMaxLength} characters.`];
  if (Object.keys(details).length > 0) throw validationFailed(details);
  return { to, subject, text: input.text };
}

/** Records the message and schedules its delivery after this mutation commits. */
export async function queueEmail(ctx: MutationCtx, user: AuthUser, input: DeliveryInput): Promise<EmailView> {
  const message = validateEmail(input);
  await enforceRateLimit(ctx, "email.send", [user.id]);
  const messageId = await ctx.db.insert("emailMessages", { ownerId: user.id, ...message, status: "queued", attempts: 0, updatedAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.email.internal.deliver, { messageId });
  return toView((await ctx.db.get("emailMessages", messageId))!);
}

export async function getEmail(ctx: QueryCtx, user: AuthUser, messageId: Id<"emailMessages">): Promise<EmailView> {
  const message = await ctx.db.get("emailMessages", messageId);
  if (message === null || message.ownerId !== user.id) throw notFound("Message not found.");
  return toView(message);
}

/** For the delivery action: the message, while it is still queued. */
export async function messageForDelivery(ctx: QueryCtx, messageId: Id<"emailMessages">): Promise<DeliveryInput | null> {
  const message = await ctx.db.get("emailMessages", messageId);
  if (message === null || message.status !== "queued") return null;
  return { to: message.to, subject: message.subject, text: message.text };
}

/** Records the delivery outcome on the row; the body is dropped once it is handed over. */
export async function recordDelivery(
  ctx: MutationCtx,
  input: { messageId: Id<"emailMessages">; status: Exclude<EmailStatus, "queued">; providerMessageId?: string },
): Promise<null> {
  const message = await ctx.db.get("emailMessages", input.messageId);
  if (message === null) return null;
  await ctx.db.patch("emailMessages", message._id, {
    status: input.status,
    attempts: message.attempts + 1,
    ...(input.providerMessageId === undefined ? {} : { providerMessageId: input.providerMessageId }),
    text: "",
    updatedAt: Date.now(),
  });
  return null;
}

// ── Provider call (no ctx: the action injects fetch, tests stub it) ───────

export type EmailProviderConfig = { url: string; key: string; from: string };

export function emailProviderConfig(): EmailProviderConfig | null {
  if (!featureEnabled("EMAIL_ENABLED", ["EMAIL_PROVIDER_URL", "EMAIL_PROVIDER_KEY", "EMAIL_FROM"])) return null;
  return { url: requireEnv("EMAIL_PROVIDER_URL"), key: requireEnv("EMAIL_PROVIDER_KEY"), from: requireEnv("EMAIL_FROM") };
}

const ATTEMPTS = 3;

/** Sends one message; transient failures (network, 5xx, 429) are retried a bounded number of times. */
export async function sendEmail(
  deps: { fetch: typeof fetch; sleep?: (ms: number) => Promise<void> },
  config: EmailProviderConfig | null,
  message: DeliveryInput,
): Promise<{ status: "sent" | "skipped" | "failed"; providerMessageId?: string }> {
  if (config === null) {
    logEvent({ fn: "email.deliver", event: "skipped_gate_off", requestId: null, elapsedMs: null });
    return { status: "skipped" };
  }
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    let response: Response | undefined;
    try {
      response = await deps.fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.key}` },
        body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, text: message.text }),
      });
    } catch {
      response = undefined;
    }
    if (response?.ok) {
      const payload = (await response.json().catch(() => ({}))) as { id?: unknown };
      if (typeof payload.id !== "string" || payload.id === "") throw new AppError("service_unavailable", "The email provider sent an unexpected response.");
      return { status: "sent", providerMessageId: payload.id };
    }
    const transient = response === undefined || response.status >= 500 || response.status === 429;
    if (!transient || attempt === ATTEMPTS) break;
    await sleep(200 * 2 ** (attempt - 1));
  }
  logEvent({ fn: "email.deliver", event: "error", requestId: null, elapsedMs: null, code: "service_unavailable" });
  return { status: "failed" };
}
