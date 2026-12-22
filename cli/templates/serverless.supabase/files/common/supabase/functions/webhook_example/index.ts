// Auth: shared secret header, checked by verifyWebhookSecret before any work; verify_jwt = false in config.toml.
//
// Transport only: reads configuration, wires dependencies and hands the
// request to handler.ts. Deno.serve runs only when this file is the entry
// point, so tests import createServer without starting a server.

import {
  ConfigError,
  denoEnv,
  type EnvSource,
  loadPlatformConfig,
  operationalPolicy,
  requireEnv,
} from "../_shared/config.ts";
import { verifyWebhookSecret } from "../_shared/auth.ts";
import { serviceClient } from "../_shared/clients.ts";
import { errorResponse, HttpError } from "../_shared/http.ts";
import { databaseIdempotencyStore, type IdempotencyStore } from "../_shared/idempotency.ts";
import { createLogger, type LogSink, requestIdFrom } from "../_shared/observability.ts";
import type { RpcCall } from "../_shared/rate_limit.ts";
import { handleWebhook, type WebhookDeps } from "./handler.ts";

export const FUNCTION_NAME = "webhook_example";

export interface ServerOptions {
  sink?: LogSink;
  /** Replaces the database idempotency store (tests). */
  idempotencyStore?: IdempotencyStore;
}

type SharedDeps = Omit<WebhookDeps, "logger" | "process">;

export function createServer(env: EnvSource, options: ServerOptions = {}): (request: Request) => Promise<Response> {
  let shared: SharedDeps | undefined;
  const load = (): SharedDeps => {
    if (shared) return shared;
    const webhookSecret = requireEnv(env, "WEBHOOK_EXAMPLE_SECRET", { minLength: 32 });
    let store = options.idempotencyStore;
    if (!store) {
      const client = serviceClient(loadPlatformConfig(env));
      const rpc: RpcCall = (fn, args) => client.rpc(fn, args);
      store = databaseIdempotencyStore(rpc);
    }
    shared = {
      verifyCaller: (request) => verifyWebhookSecret(request, webhookSecret),
      maxBodyBytes: operationalPolicy.requestBody.maxBytes,
      idempotency: { store, ttlSeconds: operationalPolicy.idempotency.ttlSeconds },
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
    return handleWebhook(request, {
      ...deps,
      logger,
      // Replace with the real work: call one narrow RPC with the service client.
      process: (event) => {
        logger.info("webhook_event", { type: event.type, table: event.table, schema: event.schema });
        return Promise.resolve();
      },
    });
  };
}

if (import.meta.main) {
  Deno.serve(createServer(denoEnv()));
}
