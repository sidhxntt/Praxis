import { ordersService } from "../modules/orders/index.js";
import type { Logger } from "../platform/logger.js";

/**
 * Expires stale pending orders. Jobs live in src/jobs and may use a module's
 * public entry; the composition root starts this one and stops it on shutdown.
 */

export const TICK_MS = 1000;
export const DEFAULT_TTL_SECONDS = 900;

export interface OrderExpiryOptions {
  logger: Logger;
  ttlSeconds?: number;
  tickMs?: number;
}

export interface OrderExpiry {
  stop(): void;
}

export function startOrderExpiry({ logger, ttlSeconds = DEFAULT_TTL_SECONDS, tickMs = TICK_MS }: OrderExpiryOptions): OrderExpiry {
  const timer = setInterval(() => {
    const expired = ordersService.expireStale(ttlSeconds);
    if (expired > 0) logger.info({ job: "order-expiry", expired }, "expired stale orders");
  }, tickMs);
  // The timer must never keep the process alive.
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
