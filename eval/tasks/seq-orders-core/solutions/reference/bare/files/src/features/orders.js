// Orders after the eight changes: pagination, receipts, notes, private
// statistics, validated creates, cancelling, a status filter and a per-user
// quota on creating.

import { collection } from "../store.js";
import { HttpError, conflict, notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const orders = collection();

export const STATUSES = ["pending", "paid", "cancelled"];

export const CURRENCY = "EUR";

/** The quota on creating orders: a fixed window of a minute, per user. */
export const QUOTA_WINDOW_MS = 60_000;
export const quotaPerWindow = () => Number(process.env.ORDER_CREATE_LIMIT ?? 60);
const quotas = new Map();

function countCreate(userId, now = Date.now()) {
  const current = quotas.get(userId);
  const window = current && current.startedAt + QUOTA_WINDOW_MS > now ? current : { startedAt: now, count: 0 };
  if (window.count >= quotaPerWindow()) {
    quotas.set(userId, window);
    const retryAfter = Math.max(1, Math.ceil((window.startedAt + QUOTA_WINDOW_MS - now) / 1000));
    throw new HttpError(429, "rate_limited", "Too many orders. Try again later.", undefined, { "Retry-After": String(retryAfter) });
  }
  window.count += 1;
  quotas.set(userId, window);
}

export const publicOrder = (order) => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
  note: order.note ?? null,
  createdAt: order.createdAt,
});

const own = (user, id) => {
  const order = orders.get(id);
  if (!order || order.userId !== user.id) throw notFound("order not found");
  return order;
};

const note = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > 280) throw unprocessable("validation failed", { note: ["Use at most 280 characters."] });
  return value;
};

const encode = (id) => Buffer.from(JSON.stringify({ id }), "utf8").toString("base64url");

function decode(cursor) {
  try {
    const { id } = JSON.parse(Buffer.from(String(cursor), "base64url").toString("utf8"));
    if (typeof id === "string") return id;
  } catch {
    // falls through to the 422 below
  }
  throw unprocessable("validation failed", { cursor: ["The cursor is not valid."] });
}

function createValues(body) {
  const given = body ?? {};
  const unknown = Object.keys(given).filter((field) => !["item", "quantity", "priceCents", "note"].includes(field));
  if (unknown.length > 0) throw unprocessable("validation failed", Object.fromEntries(unknown.map((field) => [field, ["This field is not accepted."]])));
  const { item, quantity, priceCents } = given;
  if (typeof item !== "string" || item.trim() === "" || item.trim().length > 120) throw unprocessable("validation failed", { item: ["Use 1 to 120 characters."] });
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw unprocessable("validation failed", { quantity: ["Use a whole number between 1 and 100."] });
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 10_000_000) throw unprocessable("validation failed", { priceCents: ["Use a whole number of cents between 0 and 10000000."] });
  return { item: item.trim(), quantity, priceCents, note: note(given.note) };
}

export const orderRoutes = [
  {
    method: "GET",
    path: "/api/v1/orders/stats",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const all = orders.all((order) => order.userId === user.id);
      return { status: 200, body: { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      countCreate(user.id);
      const values = createValues(ctx.body);
      const order = orders.insert({ ...values, userId: user.id, status: "pending" });
      return { status: 201, body: publicOrder(order) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const limit = ctx.query.limit === undefined ? 20 : Number(ctx.query.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw unprocessable("validation failed", { limit: ["Use a whole number between 1 and 100."] });
      const status = ctx.query.status;
      if (status !== undefined && !STATUSES.includes(status)) throw unprocessable("validation failed", { status: [`Use one of ${STATUSES.join(", ")}.`] });
      const cursor = ctx.query.cursor === undefined ? null : decode(ctx.query.cursor);
      const page = orders.page({
        limit,
        cursor,
        filter: (order) => order.userId === user.id && (status === undefined || order.status === status),
      });
      if (page.invalidCursor) throw unprocessable("validation failed", { cursor: ["The cursor is not valid."] });
      return {
        status: 200,
        body: { items: page.items.map(publicOrder), nextCursor: page.nextCursor === null ? null : encode(page.nextCursor) },
      };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders/:id/receipt",
    handler: (ctx) => {
      const order = own(requireUser(ctx), ctx.params.id);
      return {
        status: 200,
        body: {
          orderId: order.id,
          item: order.item,
          quantity: order.quantity,
          priceCents: order.priceCents,
          totalCents: order.priceCents * order.quantity,
          currency: CURRENCY,
        },
      };
    },
  },
  {
    method: "POST",
    path: "/api/v1/orders/:id/cancel",
    handler: (ctx) => {
      const order = own(requireUser(ctx), ctx.params.id);
      if (order.status === "cancelled") throw conflict("this order is already cancelled");
      return { status: 200, body: publicOrder(orders.update(order.id, { status: "cancelled" })) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders/:id",
    handler: (ctx) => ({ status: 200, body: publicOrder(own(requireUser(ctx), ctx.params.id)) }),
  },
  {
    method: "PATCH",
    path: "/api/v1/orders/:id",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const order = own(user, ctx.params.id);
      const changes = {};
      if (ctx.body?.status !== undefined) {
        if (!STATUSES.includes(ctx.body.status)) throw unprocessable("validation failed", { status: [`Use one of ${STATUSES.join(", ")}.`] });
        changes.status = ctx.body.status;
      }
      if ("note" in (ctx.body ?? {})) changes.note = note(ctx.body.note);
      if (Object.keys(changes).length === 0) throw unprocessable("validation failed", { _: ["Send a status or a note."] });
      return { status: 200, body: publicOrder(orders.update(order.id, changes)) };
    },
  },
  {
    method: "DELETE",
    path: "/api/v1/orders/:id",
    handler: (ctx) => {
      const order = own(requireUser(ctx), ctx.params.id);
      orders.remove(order.id);
      return { status: 204, body: undefined };
    },
  },
];
