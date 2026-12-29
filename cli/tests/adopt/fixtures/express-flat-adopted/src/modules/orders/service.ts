import { OrderNotFoundError } from "./errors.js";
import { formatPrice } from "./money.js";
import type { OrderRow, OrdersRepository } from "./repository.js";
import type { NewOrder, Order } from "./schemas.js";
// @praxis:imports

export function createOrdersService({ orders }: { orders: OrdersRepository }) {
  const existing = async (id: number): Promise<OrderRow> => {
    const row = await orders.findById(id);
    if (!row) throw new OrderNotFoundError();
    return row;
  };

  return {
    async list(ownerId: number): Promise<Order[]> {
      return (await orders.listFor(ownerId)).map(shown);
    },

    async create(ownerId: number, input: NewOrder): Promise<Order> {
      return shown(await orders.create(ownerId, input));
    },

    async get(id: number): Promise<Order> {
      return shown(await existing(id));
    },

    async close(id: number): Promise<Order> {
      return shown(await orders.setStatus((await existing(id)).id, "closed"));
    },

    // @praxis:service
  };
}

export type OrdersService = ReturnType<typeof createOrdersService>;

const shown = (row: OrderRow): Order => ({ id: row.id, title: row.title, price: formatPrice(row.price), status: row.status });
