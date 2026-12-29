import type { Database } from "../../platform/database.js";
import type { NewOrder } from "./schemas.js";

export type OrdersDatabase = Pick<Database, "order">;

export interface OrderRow {
  id: number;
  title: string;
  /** In cents. */
  price: number;
  status: string;
}

export function createOrdersRepository(db: OrdersDatabase) {
  return {
    listFor: (ownerId: number): Promise<OrderRow[]> => db.order.findMany({ where: { ownerId }, orderBy: { id: "asc" } }),
    findById: (id: number): Promise<OrderRow | null> => db.order.findUnique({ where: { id } }),
    create: (ownerId: number, input: NewOrder): Promise<OrderRow> => db.order.create({ data: { ...input, ownerId } }),
    setStatus: (id: number, status: string): Promise<OrderRow> => db.order.update({ where: { id }, data: { status } }),
  };
}

export type OrdersRepository = ReturnType<typeof createOrdersRepository>;
