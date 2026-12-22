// jobs_worker: operator-only. Claims queued jobs (public.claim_jobs), runs each
// by name (jobs.ts) and finishes it (public.finish_job): done, retry until the
// fifth attempt, then dead (archived). A dry run counts nothing and changes nothing.

import { assertMethod, errorResponse, HttpError, json, parseJsonText, readTextBody } from "../_shared/http.ts";
import type { Logger } from "../_shared/observability.ts";
import type { JobContext, JobHandler } from "./jobs.ts";

export const MAX_ATTEMPTS = 5;

export interface ClaimedJob {
  id: number;
  attempts: number;
  name: string;
  payload: Record<string, unknown>;
}

export interface JobQueue {
  claim(limit: number, visibilitySeconds: number): Promise<ClaimedJob[]>;
  finish(id: number, outcome: "done" | "retry" | "dead"): Promise<void>;
}

export interface JobsWorkerDeps {
  /** Authenticates the caller before any work; index.ts wires verifyServiceRoleBearer. */
  authenticate: (request: Request, body: string) => Promise<{ id: string } | null>;
  queue: JobQueue;
  jobs: Record<string, JobHandler>;
  context: Omit<JobContext, "logger">;
  maxBodyBytes: number;
  logger: Logger;
}

export interface JobsWorkerInput {
  dryRun: boolean;
  limit: number;
}

/** Checks the body's shape and returns it typed, or throws 422 with field details. */
export function parseJobsWorkerInput(input: unknown): JobsWorkerInput {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HttpError(422, "validation_failed", "The body must be a JSON object.", { body: ["Expected an object."] });
  }
  const body = input as Record<string, unknown>;
  const details: Record<string, string[]> = {};
  const dryRun = body.dryRun ?? true;
  const limit = body.limit ?? 10;
  if (typeof dryRun !== "boolean") details.dryRun = ["Expected true or false."];
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    details.limit = ["Expected 1 to 100."];
  }
  if (Object.keys(details).length > 0) throw new HttpError(422, "validation_failed", "The body is invalid.", details);
  return { dryRun: dryRun as boolean, limit: limit as number };
}

export async function handleJobsWorker(request: Request, deps: JobsWorkerDeps): Promise<Response> {
  const { logger } = deps;
  const headers = new Headers({ "x-request-id": logger.requestId });
  try {
    assertMethod(request, ["POST"]);
    const body = await readTextBody(request, deps.maxBodyBytes);
    await deps.authenticate(request, body);
    const input = parseJobsWorkerInput(parseJsonText(body));
    if (input.dryRun) return json({ dryRun: true, processed: 0, failed: 0 }, 200, headers);
    let processed = 0;
    let failed = 0;
    for (const job of await deps.queue.claim(input.limit, 60)) {
      const run = deps.jobs[job.name];
      try {
        if (!run) throw new Error(`no job named ${job.name}`);
        await run(job.payload, { ...deps.context, logger });
        await deps.queue.finish(job.id, "done");
        processed += 1;
        logger.info("job_done", { job: job.name, id: job.id, attempts: job.attempts });
      } catch (error) {
        failed += 1;
        const outcome = job.attempts >= MAX_ATTEMPTS || !run ? "dead" : "retry";
        await deps.queue.finish(job.id, outcome);
        logger.error("job_failed", { job: job.name, id: job.id, attempts: job.attempts, outcome, error });
      }
    }
    return json({ dryRun: false, processed, failed }, 200, headers);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    logger.log(status >= 500 ? "error" : "warn", "request_failed", {
      status,
      code: error instanceof HttpError ? error.code : "internal_error",
      ...(status >= 500 ? { error } : {}),
    });
    return errorResponse(error, logger.requestId, headers);
  }
}
