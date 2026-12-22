import { OrderNotFoundError } from "./errors.js";
import type { OrderRecord, OrdersRepository } from "./repository.js";
import { STATUSES, type CreateOrderInput, type CreateOrdersInput, type ListOrdersQuery, type OrderTotals, type PublicOrder, type UpdateOrderInput } from "./schemas.js";

/** Business rules of orders, after the eight changes. Knows nothing about HTTP. */

export interface OrdersServiceDependencies {
  orders: OrdersRepository;
}

export const publicOrder = (order: OrderRecord): PublicOrder => ({
  id: order.id,
  item: order.item,
  quantity: order.quantity,
  priceCents: order.priceCents,
  status: order.status,
  currency: order.currency,
  priority: order.priority,
  createdAt: order.createdAt,
});

export function createOrdersService({ orders }: OrdersServiceDependencies) {
  const own = (userId: string, id: string): OrderRecord => {
    const order = orders.findById(id);
    if (!order || order.userId !== userId) throw new OrderNotFoundError();
    return order;
  };

  const write = (userId: string, input: CreateOrderInput): OrderRecord =>
    orders.create({ ...input, userId, status: "pending", archived: false });

  return {
    create(userId: string, input: CreateOrderInput): PublicOrder {
      return publicOrder(write(userId, input));
    },

    /** Every entry is validated before any of them is written. */
    createMany(userId: string, input: CreateOrdersInput): PublicOrder[] {
      return input.orders.map((entry) => publicOrder(write(userId, entry)));
    },

    list(userId: string, query: ListOrdersQuery): PublicOrder[] {
      const search = query.item?.toLowerCase();
      const from = query.from === undefined ? undefined : Date.parse(query.from);
      const to = query.to === undefined ? undefined : Date.parse(query.to);
      return orders
        .list((order) => {
          if (order.userId !== userId || order.archived) return false;
          if (search !== undefined && !order.item.toLowerCase().includes(search)) return false;
          const created = Date.parse(order.createdAt);
          if (from !== undefined && created < from) return false;
          if (to !== undefined && created > to) return false;
          return true;
        })
        .map(publicOrder);
    },

    listArchived(userId: string): PublicOrder[] {
      return orders.list((order) => order.userId === userId && order.archived).map(publicOrder);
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

    /** Archives instead of removing, so the row is still there to report on. */
    archive(userId: string, id: string): void {
      const order = own(userId, id);
      if (!order.archived) orders.update(order.id, { archived: true });
    },

    /** Public summary over every order that is not archived. */
    stats(): { count: number; totalCents: number } {
      const all = orders.list((order) => !order.archived);
      return { count: all.length, totalCents: all.reduce((sum, order) => sum + order.priceCents * order.quantity, 0) };
    },

    /** The caller's own totals, by status. */
    totals(userId: string): OrderTotals {
      const mine = orders.list((order) => order.userId === userId && !order.archived);
      const byStatus = Object.fromEntries(STATUSES.map((status) => [status, mine.filter((order) => order.status === status).length])) as OrderTotals["byStatus"];
      return { count: mine.length, totalCents: mine.reduce((sum, order) => sum + order.priceCents * order.quantity, 0), byStatus };
    },
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;
