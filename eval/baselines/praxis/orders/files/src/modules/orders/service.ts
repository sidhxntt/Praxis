import { OrderNotFoundError } from "./errors.js";
import type { OrderRecord, OrdersRepository } from "./repository.js";
import type { CreateOrderInput, PublicOrder, UpdateOrderInput } from "./schemas.js";

/** Business rules of orders. Knows nothing about HTTP. */

export interface OrdersServiceDependencies {
  orders: OrdersRepository;
}

export const publicOrder = (order: OrderRecord): PublicOrder => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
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
      return publicOrder(orders.create({ ...input, userId, status: "pending" }));
    },

    list(userId: string): PublicOrder[] {
      return orders.list((order) => order.userId === userId).map(publicOrder);
    },

    get(userId: string, id: string): PublicOrder {
      return publicOrder(own(userId, id));
    },

    update(userId: string, id: string, input: UpdateOrderInput): PublicOrder {
      const order = own(userId, id);
      const updated = orders.update(order.id, { status: input.status });
      if (!updated) throw new OrderNotFoundError();
      return publicOrder(updated);
    },

    remove(userId: string, id: string): void {
      orders.remove(own(userId, id).id);
    },

    /** Public summary over every order, for the status page. */
    stats(): { count: number; totalCents: number } {
      const all = orders.list();
      return { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) };
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
