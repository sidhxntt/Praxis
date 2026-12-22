import { z } from "zod";

/** Request and response shapes of the orders module. */

export const STATUSES = ["pending", "paid", "cancelled"] as const;

export const createOrderSchema = z.object({
  item: z.string({ error: "Enter an item." }).trim().min(1, "Enter an item.").max(120, "Use at most 120 characters."),
  quantity: z.number({ error: "Enter a whole number." }).int("Enter a whole number."),
  priceCents: z.number({ error: "Enter a whole number of cents." }).int("Enter a whole number of cents."),
});

export const updateOrderSchema = z.object({
  status: z.enum(STATUSES, { error: `Use one of ${STATUSES.join(", ")}.` }),
});

export type CreateOrderInput = z.output<typeof createOrderSchema>;
export type UpdateOrderInput = z.output<typeof updateOrderSchema>;

/** An order as the API returns it. */
export interface PublicOrder {
  id: string;
  item: string;
  quantity: number;
  priceCents: number;
  status: (typeof STATUSES)[number];
  createdAt: string;
}
