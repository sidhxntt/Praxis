import { z } from "zod";

/** Request and response shapes of the orders module, after the eight changes. */

export const STATUSES = ["pending", "paid", "cancelled"] as const;

const note = z.string({ error: "Enter a note." }).max(280, "Use at most 280 characters.");

export const createOrderSchema = z.strictObject({
  item: z.string({ error: "Enter an item." }).trim().min(1, "Enter an item.").max(120, "Use at most 120 characters."),
  quantity: z
    .number({ error: "Enter a whole number." })
    .int("Enter a whole number.")
    .min(1, "Order at least 1.")
    .max(100, "Order at most 100."),
  priceCents: z
    .number({ error: "Enter a whole number of cents." })
    .int("Enter a whole number of cents.")
    .min(0, "A price cannot be negative.")
    .max(10_000_000, "Use at most 10000000 cents."),
  note: note.nullish(),
});

export const updateOrderSchema = z
  .object({
    status: z.enum(STATUSES, { error: `Use one of ${STATUSES.join(", ")}.` }).optional(),
    note: note.nullish(),
  })
  .refine((value) => value.status !== undefined || value.note !== undefined, { error: "Send a status or a note." });

/** The filter the list endpoint accepts beside limit and cursor. */
export const listOrdersQuerySchema = z.object({
  status: z.enum(STATUSES, { error: `Use one of ${STATUSES.join(", ")}.` }).optional(),
});

/** What a page cursor carries: the last order on the page. */
export const orderCursorSchema = z.object({ id: z.string().min(1) });

export type CreateOrderInput = z.output<typeof createOrderSchema>;
export type UpdateOrderInput = z.output<typeof updateOrderSchema>;
export type ListOrdersQuery = z.output<typeof listOrdersQuerySchema>;
export type OrderCursor = z.output<typeof orderCursorSchema>;

/** An order as the API returns it. */
export interface PublicOrder {
  id: string;
  item: string;
  quantity: number;
  priceCents: number;
  status: (typeof STATUSES)[number];
  /** The customer's note, or null. */
  note: string | null;
  createdAt: string;
}

/** A receipt as the API returns it. */
export interface OrderReceipt {
  orderId: string;
  item: string;
  quantity: number;
  priceCents: number;
  totalCents: number;
  currency: string;
}
