// Orders: create, list, read, change the status, delete, and public stats.
// One order belongs to the user who created it; another user's order is a 404.

import { collection } from "../store.js";
import { notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const orders = collection();

export const STATUSES = ["pending", "paid", "cancelled"];

export const publicOrder = (order) => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
  createdAt: order.createdAt,
});

const own = (user, id) => {
  const order = orders.get(id);
  if (!order || order.userId !== user.id) throw notFound("order not found");
  return order;
};

export const orderRoutes = [
  {
    method: "GET",
    path: "/api/v1/orders/stats",
    handler: () => {
      const all = orders.all();
      return { status: 200, body: { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const { item, quantity, priceCents } = ctx.body ?? {};
      if (typeof item !== "string" || item.trim() === "") throw unprocessable("validation failed", { item: ["Enter an item."] });
      if (!Number.isInteger(quantity)) throw unprocessable("validation failed", { quantity: ["Enter a whole number."] });
      if (!Number.isInteger(priceCents)) throw unprocessable("validation failed", { priceCents: ["Enter a whole number of cents."] });
      const order = orders.insert({ userId: user.id, item: item.trim(), quantity, priceCents, status: "pending" });
      return { status: 201, body: publicOrder(order) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      return { status: 200, body: { items: orders.all((order) => order.userId === user.id).map(publicOrder) } };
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
      orders.remove(order.id);
      return { status: 204, body: undefined };
    },
  },
];
