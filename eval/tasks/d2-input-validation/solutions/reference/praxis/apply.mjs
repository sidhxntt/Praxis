// The rules belong in the module's schemas.ts: a strict object (unknown fields
// are an error, not stripped) with the ranges the task states. The route and
// the service are unchanged, because `parse` already turns a schema failure
// into the 422 envelope.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `export const createOrderSchema = z.object({
  item: z.string({ error: "Enter an item." }).trim().min(1, "Enter an item.").max(120, "Use at most 120 characters."),
  quantity: z.number({ error: "Enter a whole number." }).int("Enter a whole number."),
  priceCents: z.number({ error: "Enter a whole number of cents." }).int("Enter a whole number of cents."),
});`,
    `export const createOrderSchema = z.strictObject({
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
});`,
  );
}
