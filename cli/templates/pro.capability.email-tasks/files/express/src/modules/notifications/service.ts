import { parse } from "../../http/validation.js";
import type { EnqueueOptions, JobQueue } from "../../platform/queue.js";
import { emailMessageSchema, type EmailMessage } from "./schemas.js";

/** The job the worker sends email with (src/jobs/worker.ts). */
export const SEND_EMAIL_JOB = "notifications.sendEmail";

/**
 * Queues an email for the worker, which sends it (and retries it) outside the
 * request. Invalid input is a ValidationError (422) naming the field. Pass a
 * jobId derived from what the email is about (`welcome-${user.id}`) to send it
 * once however often the caller retries. Returns the job ID.
 */
export async function queueEmail(
  queue: Pick<JobQueue, "enqueue">,
  message: EmailMessage,
  options: EnqueueOptions = {},
): Promise<string> {
  const email = parse(emailMessageSchema, message);
  return queue.enqueue(SEND_EMAIL_JOB, email, options);
}
