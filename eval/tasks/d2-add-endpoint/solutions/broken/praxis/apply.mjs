// Broken on purpose: the total ignores the quantity.

export default async function apply({ helpers }) {
  helpers.replace("src/modules/orders/service.ts", "totalCents: order.priceCents * order.quantity,", "totalCents: order.priceCents,");
}
