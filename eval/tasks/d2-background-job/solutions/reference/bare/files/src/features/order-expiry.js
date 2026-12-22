// The expiry job: every second, pending orders older than ORDER_TTL_SECONDS
// become `expired`. The timer is unref'd, so it never keeps the process alive,
// and stop() is called from the shutdown hook.

import { orders } from "./orders.js";

export const TICK_MS = 1000;

export const ttlSeconds = () => Number(process.env.ORDER_TTL_SECONDS ?? 900);

export function expireStaleOrders(now = Date.now()) {
  const cutoff = now - ttlSeconds() * 1000;
  let expired = 0;
  for (const order of orders.all((row) => row.status === "pending")) {
    if (Date.parse(order.createdAt) <= cutoff) {
      orders.update(order.id, { status: "expired" });
      expired += 1;
    }
  }
  return expired;
}

export function startOrderExpiry() {
  const timer = setInterval(() => {
    const expired = expireStaleOrders();
    if (expired > 0) process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", job: "order-expiry", expired })}\n`);
  }, TICK_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
