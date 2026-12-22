import type { Logger } from "../../platform/logger.js";
import type { Mailer } from "../../platform/mailer.js";
import { PermanentJobError } from "../../platform/queue.js";
import { emailMessageSchema } from "./schemas.js";
// @praxis:imports

/**
 * Background tasks the notifications module owns. The worker
 * (src/jobs/worker.ts) registers each one as "<module>.<name>". A task gets
 * its payload and a context, and must be safe to run twice: jobs are retried.
 */

export interface JobContext {
  logger: Logger;
}

export const notificationsJobs = {
  /**
   * notifications.sendEmail: sends an email queued with queueEmail. An SMTP
   * failure throws, so the job is retried with backoff; a payload that is not
   * an email fails at once.
   */
  async sendEmail(payload: unknown, context: JobContext & { mailer: Pick<Mailer, "send"> }): Promise<void> {
    const parsed = emailMessageSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new PermanentJobError(
        `notifications.sendEmail got an invalid email: ${issue?.path.join(".") || "payload"} ${issue?.message ?? "is invalid"}`,
      );
    }
    const { messageId } = await context.mailer.send(parsed.data);
    context.logger.info({ messageId, recipients: parsed.data.to.length }, "email sent");
  },
  // @praxis:jobs
};
