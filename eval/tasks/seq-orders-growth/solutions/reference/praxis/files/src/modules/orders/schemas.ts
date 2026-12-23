import { z } from "zod";

/** Request and response shapes of the orders module, after the eight changes. */

export const STATUSES = ["pending", "paid", "cancelled"] as const;
export const DEFAULT_CURRENCY = "EUR";
export const DEFAULT_PRIORITY = 3;
export const BULK_MAX = 20;

export const createOrderSchema = z.object({
  item: z.string({ error: "Enter an item." }).trim().min(1, "Enter an item.").max(120, "Use at most 120 characters."),
  quantity: z.number({ error: "Enter a whole number." }).int("Enter a whole number.").min(1, "Order at least 1."),
  priceCents: z.number({ error: "Enter a whole number of cents." }).int("Enter a whole number of cents.").min(0, "A price cannot be negative."),
  currency: z.string().regex(/^[A-Z]{3}$/, "Use three uppercase letters.").default(DEFAULT_CURRENCY),
  priority: z.number().int("Enter a whole number.").min(1, "Use 1 to 5.").max(5, "Use 1 to 5.").default(DEFAULT_PRIORITY),
});

export const createOrdersSchema = z.object({
  orders: z.array(createOrderSchema, { error: `Send 1 to ${BULK_MAX} orders.` }).min(1, `Send at least 1 order.`).max(BULK_MAX, `Send at most ${BULK_MAX} orders.`),
});

export const updateOrderSchema = z.object({
  status: z.enum(STATUSES, { error: `Use one of ${STATUSES.join(", ")}.` }),
});

const time = z.string().refine((value) => Number.isFinite(Date.parse(value)), "Use an ISO 8601 time.");

/** The filters the list endpoint accepts beside limit and cursor. */
export const listOrdersQuerySchema = z.object({
  item: z.string().min(1).max(120).optional(),
  from: time.optional(),
  to: time.optional(),
});

export type CreateOrderInput = z.output<typeof createOrderSchema>;
export type CreateOrdersInput = z.output<typeof createOrdersSchema>;
export type UpdateOrderInput = z.output<typeof updateOrderSchema>;
export type ListOrdersQuery = z.output<typeof listOrdersQuerySchema>;

/** An order as the API returns it. */
export interface PublicOrder {
  id: string;
  item: string;
  quantity: number;
  priceCents: number;
  status: (typeof STATUSES)[number];
  currency: string;
  priority: number;
  createdAt: string;
}

export interface OrderTotals {
  count: number;
  totalCents: number;
  byStatus: Record<(typeof STATUSES)[number], number>;
}
