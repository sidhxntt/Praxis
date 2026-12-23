import { ValidationError } from "../../http/errors.js";
import { encodeCursor, type Page, type PageRequest } from "../../http/pagination.js";
import { OrderAlreadyCancelledError, OrderNotFoundError } from "./errors.js";
import type { OrderRecord, OrdersRepository } from "./repository.js";
import type { CreateOrderInput, ListOrdersQuery, OrderCursor, OrderReceipt, PublicOrder, UpdateOrderInput } from "./schemas.js";

/** Business rules of orders, after the eight changes. Knows nothing about HTTP. */

export interface OrdersServiceDependencies {
  orders: OrdersRepository;
}

export const CURRENCY = "EUR";

export const publicOrder = (order: OrderRecord): PublicOrder => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
  note: order.note ?? null,
  createdAt: order.createdAt,
});

export function createOrdersService({ orders }: OrdersServiceDependencies) {
  const own = (userId: string, id: string): OrderRecord => {
    const order = orders.findById(id);
    if (!order || order.userId !== userId) throw new OrderNotFoundError();
    return order;
  };

  return {
    create(userId: string, input: CreateOrderInput): PublicOrder {
      return publicOrder(orders.create({ ...input, note: input.note ?? null, userId, status: "pending" }));
    },

    list(userId: string, page: PageRequest<OrderCursor>, query: ListOrdersQuery): Page<PublicOrder> {
      const mine = orders.list((order) => order.userId === userId && (query.status === undefined || order.status === query.status));
      const after = page.cursor === undefined ? 0 : mine.findIndex((order) => order.id === page.cursor?.id) + 1;
      if (page.cursor !== undefined && after === 0) throw new ValidationError({ cursor: ["The cursor is not valid. Use the nextCursor of the previous page."] });
      const items = mine.slice(after, after + page.limit);
      const last = items.at(-1);
      return {
        items: items.map(publicOrder),
        nextCursor: after + page.limit < mine.length && last !== undefined ? encodeCursor({ id: last.id }) : null,
      };
    },

    get(userId: string, id: string): PublicOrder {
      return publicOrder(own(userId, id));
    },

    update(userId: string, id: string, input: UpdateOrderInput): PublicOrder {
      const order = own(userId, id);
      const updated = orders.update(order.id, {
        ...(input.status === undefined ? {} : { status: input.status }),
        ...(input.note === undefined ? {} : { note: input.note ?? null }),
      });
      if (!updated) throw new OrderNotFoundError();
      return publicOrder(updated);
    },

    cancel(userId: string, id: string): PublicOrder {
      const order = own(userId, id);
      if (order.status === "cancelled") throw new OrderAlreadyCancelledError();
      const updated = orders.update(order.id, { status: "cancelled" });
      if (!updated) throw new OrderNotFoundError();
      return publicOrder(updated);
    },

    remove(userId: string, id: string): void {
      orders.remove(own(userId, id).id);
    },

    /** The caller's order, totalled. */
    receipt(userId: string, id: string): OrderReceipt {
      const order = own(userId, id);
      return {
        orderId: order.id,
        item: order.item,
        quantity: order.quantity,
        priceCents: order.priceCents,
        totalCents: order.priceCents * order.quantity,
        currency: CURRENCY,
      };
    },

    /** Summary over the caller's own orders. */
    stats(userId: string): { count: number; totalCents: number } {
      const all = orders.list((order) => order.userId === userId);
      return { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) };
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
