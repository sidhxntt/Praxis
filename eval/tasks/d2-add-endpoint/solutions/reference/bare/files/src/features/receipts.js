// GET /api/v1/orders/:id/receipt: the caller's order, totalled.

import { notFound } from "../http.js";
import { requireUser } from "../auth.js";
import { orders } from "./orders.js";

export const CURRENCY = "EUR";

export const receiptRoutes = [
  {
    method: "GET",
    path: "/api/v1/orders/:id/receipt",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const order = orders.get(ctx.params.id);
      if (!order || order.userId !== user.id) throw notFound("order not found");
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
];
