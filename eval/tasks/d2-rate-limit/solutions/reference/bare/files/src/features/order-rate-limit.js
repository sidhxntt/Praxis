// A fixed-window limit on order creation, counted per user.

import { HttpError } from "../http.js";

export const WINDOW_MS = 60_000;

export const limitPerWindow = () => Number(process.env.ORDER_CREATE_LIMIT ?? 60);

const windows = new Map();

/** Counts one attempt for a user; throws 429 with Retry-After when over the limit. */
export function countCreate(userId, now = Date.now()) {
  const current = windows.get(userId);
  const window = current && current.startedAt + WINDOW_MS > now ? current : { startedAt: now, count: 0 };
  if (window.count >= limitPerWindow()) {
    const retryAfter = Math.max(1, Math.ceil((window.startedAt + WINDOW_MS - now) / 1000));
    windows.set(userId, window);
    throw new HttpError(429, "rate_limited", "Too many orders. Try again later.", undefined, { "Retry-After": String(retryAfter) });
  }
  window.count += 1;
  windows.set(userId, window);
}
