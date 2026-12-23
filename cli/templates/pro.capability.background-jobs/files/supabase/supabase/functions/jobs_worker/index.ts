// Auth: operator-only (a schedule, a database webhook or an operator); the bearer must be the service-role key.
//
// Transport only: reads configuration, wires dependencies and hands the
// request to handler.ts. Deno.serve runs only when this file is the entry
// point, so tests import createServer without starting a server.

import { verifyServiceRoleBearer } from "../_shared/auth.ts";
import { serviceClient } from "../_shared/clients.ts";
import { ConfigError, denoEnv, type EnvSource, loadPlatformConfig, operationalPolicy } from "../_shared/config.ts";
import { errorResponse, HttpError } from "../_shared/http.ts";
import { createLogger, type LogSink, requestIdFrom } from "../_shared/observability.ts";
import { type ClaimedJob, handleJobsWorker, type JobQueue, type JobsWorkerDeps } from "./handler.ts";
import { JOBS } from "./jobs.ts";

export const FUNCTION_NAME = "jobs_worker";

export interface ServerOptions {
  sink?: LogSink;
  /** Replaces the database queue (tests). */
  queue?: JobQueue;
}

type SharedDeps = Omit<JobsWorkerDeps, "logger">;

/** The queue behind public.claim_jobs and public.finish_job, through the service client. */
export function databaseQueue(
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>,
): JobQueue {
  return {
    async claim(limit, visibilitySeconds) {
      const { data, error } = await rpc("claim_jobs", { p_limit: limit, p_visibility_seconds: visibilitySeconds });
      if (error) throw error;
      return (data ?? []) as ClaimedJob[];
    },
    async finish(id, outcome) {
      const { error } = await rpc("finish_job", { p_id: id, p_outcome: outcome });
      if (error) throw error;
    },
  };
}

export function createServer(env: EnvSource, options: ServerOptions = {}): (request: Request) => Promise<Response> {
  let shared: SharedDeps | undefined;
  const load = (): SharedDeps => {
    if (shared) return shared;
    const platform = loadPlatformConfig(env);
    let queue = options.queue;
    if (!queue) {
      const client = serviceClient(platform);
      queue = databaseQueue((fn, args) => client.rpc(fn, args));
    }
    shared = {
      authenticate: async (request) => {
        await verifyServiceRoleBearer(request, platform.serviceRoleKey);
        return null;
      },
      queue,
      jobs: JOBS,
      context: {
        // @praxis:job-wiring
      },
      maxBodyBytes: operationalPolicy.requestBody.maxBytes,
    };
    return shared;
  };

  return (request) => {
    const logger = createLogger({ fn: FUNCTION_NAME, requestId: requestIdFrom(request), sink: options.sink });
    let deps: SharedDeps;
    try {
      deps = load();
    } catch (error) {
      logger.error("config_invalid", { key: error instanceof ConfigError ? error.key : "unknown" });
      return Promise.resolve(
        errorResponse(new HttpError(500, "misconfigured", "The function is not configured."), logger.requestId),
      );
    }
    return handleJobsWorker(request, { ...deps, logger });
  };
}

if (import.meta.main) {
  Deno.serve(createServer(denoEnv()));
}
