// Broken on purpose: the total ignores the quantity.

export default async function apply({ helpers }) {
  helpers.replace("src/features/receipts.js", "totalCents: order.priceCents * order.quantity,", "totalCents: order.priceCents,");
}
