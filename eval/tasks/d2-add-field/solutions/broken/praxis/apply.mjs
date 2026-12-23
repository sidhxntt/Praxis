// Broken on purpose: the note is stored and echoed by create, but the shared
// mapper leaves it out, so reading or listing an order never shows it.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    `  note: order.note ?? null,
  createdAt: order.createdAt,`,
    `  note: null,
  createdAt: order.createdAt,`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `      return publicOrder(orders.create({ ...input, note: input.note ?? null, userId, status: "pending" }));`,
    `      const created = orders.create({ ...input, note: input.note ?? null, userId, status: "pending" });
      return { ...publicOrder(created), note: created.note };`,
  );
}
