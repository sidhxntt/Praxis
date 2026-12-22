// The jobs jobs_worker runs, by name. A job is idempotent: it may run again
// after a timeout or a failure. Queue one from SQL with
// `select public.enqueue_job('<name>', '{...}'::jsonb);` (service_role).

import type { Logger } from "../_shared/observability.ts";

export interface JobContext {
  logger: Logger;
  // @praxis:job-context
}

export type JobHandler = (payload: Record<string, unknown>, context: JobContext) => Promise<void>;

export const JOBS: Record<string, JobHandler> = {
  /** Does nothing: proves the queue and the worker are wired. */
  ping: (_payload, context) => {
    context.logger.info("job_ping");
    return Promise.resolve();
  },
  // @praxis:jobs
};
