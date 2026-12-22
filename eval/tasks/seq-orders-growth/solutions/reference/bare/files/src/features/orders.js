// Orders after the eight changes: bulk creation, totals, a currency, a search,
// archiving instead of deleting, retry-safe creation, a priority and a date
// range filter.

import { createHash } from "node:crypto";
import { collection } from "../store.js";
import { HttpError, notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const orders = collection();

export const STATUSES = ["pending", "paid", "cancelled"];
export const DEFAULT_CURRENCY = "EUR";
export const DEFAULT_PRIORITY = 3;
export const BULK_MAX = 20;

/** Idempotency-Key -> { fingerprint, response } for retried creates. */
const idempotent = new Map();

export const publicOrder = (order) => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
  currency: order.currency,
  priority: order.priority,
  createdAt: order.createdAt,
});

const own = (user, id) => {
  const order = orders.get(id);
  if (!order || order.userId !== user.id) throw notFound("order not found");
  return order;
};

function createValues(body) {
  const given = body ?? {};
  const { item, quantity, priceCents, currency, priority } = given;
  if (typeof item !== "string" || item.trim() === "" || item.trim().length > 120) throw unprocessable("validation failed", { item: ["Use 1 to 120 characters."] });
  if (!Number.isInteger(quantity) || quantity < 1) throw unprocessable("validation failed", { quantity: ["Use a whole number of at least 1."] });
  if (!Number.isInteger(priceCents) || priceCents < 0) throw unprocessable("validation failed", { priceCents: ["Use a whole number of cents."] });
  if (currency !== undefined && (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency))) throw unprocessable("validation failed", { currency: ["Use three uppercase letters."] });
  if (priority !== undefined && (!Number.isInteger(priority) || priority < 1 || priority > 5)) throw unprocessable("validation failed", { priority: ["Use a whole number between 1 and 5."] });
  return {
    item: item.trim(),
    quantity,
    priceCents,
    currency: currency ?? DEFAULT_CURRENCY,
    priority: priority ?? DEFAULT_PRIORITY,
  };
}

const time = (value, field) => {
  if (value === undefined) return undefined;
  const parsed = Date.parse(String(value));
  if (!Number.isFinite(parsed)) throw unprocessable("validation failed", { [field]: ["Use an ISO 8601 time."] });
  return parsed;
};

const fingerprint = (body) => createHash("sha256").update(JSON.stringify(body ?? null)).digest("hex");

export const orderRoutes = [
  {
    method: "GET",
    path: "/api/v1/orders/stats",
    handler: () => {
      const all = orders.all((order) => !order.archived);
      return { status: 200, body: { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) } };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders/totals",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const mine = orders.all((order) => order.userId === user.id && !order.archived);
      const byStatus = Object.fromEntries(STATUSES.map((status) => [status, mine.filter((order) => order.status === status).length]));
      return {
        status: 200,
        body: { count: mine.length, totalCents: mine.reduce((sum, order) => sum + order.priceCents * order.quantity, 0), byStatus },
      };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders/archived",
    handler: (ctx) => {
      const user = requireUser(ctx);
      return { status: 200, body: { items: orders.all((order) => order.userId === user.id && order.archived === true).map(publicOrder) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/orders/bulk",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const list = ctx.body?.orders;
      if (!Array.isArray(list) || list.length < 1 || list.length > BULK_MAX) {
        throw unprocessable("validation failed", { orders: [`Send 1 to ${BULK_MAX} orders.`] });
      }
      // Validate every entry before writing any of them.
      const values = list.map((entry) => createValues(entry));
      const created = values.map((entry) => orders.insert({ ...entry, userId: user.id, status: "pending", archived: false }));
      return { status: 201, body: { items: created.map(publicOrder) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const key = ctx.headers["idempotency-key"];
      const print = fingerprint(ctx.body);
      if (typeof key === "string" && key !== "") {
        const stored = idempotent.get(`${user.id}:${key}`);
        if (stored && stored.fingerprint !== print) throw new HttpError(409, "idempotency_key_reused", "this Idempotency-Key was already used for a different request");
        if (stored) return stored.response;
      }
      const values = createValues(ctx.body);
      const order = orders.insert({ ...values, userId: user.id, status: "pending", archived: false });
      const response = { status: 201, body: publicOrder(order) };
      if (typeof key === "string" && key !== "") idempotent.set(`${user.id}:${key}`, { fingerprint: print, response });
      return response;
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const search = ctx.query.item === undefined ? null : String(ctx.query.item).toLowerCase();
      const from = time(ctx.query.from, "from");
      const to = time(ctx.query.to, "to");
      const items = orders.all((order) => {
        if (order.userId !== user.id || order.archived) return false;
        if (search !== null && !order.item.toLowerCase().includes(search)) return false;
        const created = Date.parse(order.createdAt);
        if (from !== undefined && created < from) return false;
        if (to !== undefined && created > to) return false;
        return true;
      });
      return { status: 200, body: { items: items.map(publicOrder) } };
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
      const status = ctx.body?.status;
      if (!STATUSES.includes(status)) throw unprocessable("validation failed", { status: [`Use one of ${STATUSES.join(", ")}.`] });
      return { status: 200, body: publicOrder(orders.update(order.id, { status })) };
    },
  },
  {
    method: "DELETE",
    path: "/api/v1/orders/:id",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const order = own(user, ctx.params.id);
      if (!order.archived) orders.update(order.id, { archived: true });
      return { status: 204, body: undefined };
    },
  },
];
