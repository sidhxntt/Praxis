import type { Logger } from "../../platform/logger.js";
import { PermanentJobError } from "../../platform/queue.js";
import { processPayloadSchema } from "./schemas.js";
// @praxis:imports

/**
 * Background tasks the example module owns. The worker (src/jobs/worker.ts)
 * registers each one as "<module>.<name>", and the scheduler
 * (src/jobs/scheduler.ts) runs the scheduled ones. A task gets its payload
 * and a context, and must be safe to run twice: jobs are retried.
 */

export interface JobContext {
  logger: Logger;
}

export const exampleJobs = {
  /**
   * example.process: processes one resource. Enqueue it with
   * `queue.enqueue("example.process", { resourceId })`. An invalid payload
   * fails at once (PermanentJobError) instead of being retried.
   */
  async process(payload: unknown, context: JobContext): Promise<void> {
    const parsed = processPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new PermanentJobError(
        `example.process needs { resourceId }: ${issue?.path.join(".") || "payload"} ${issue?.message ?? "is invalid"}`,
      );
    }
    context.logger.info({ resourceId: parsed.data.resourceId }, "example processed");
  },
  // @praxis:jobs
};
