// Broken on purpose: the note is stored and echoed by create, but the shared
// mapper leaves it out, so reading or listing an order never shows it.

export default async function apply({ helpers }) {
  helpers.replace("src/features/orders.js", "  note: order.note ?? null,\n", "");
  helpers.replace(
    "src/features/orders.js",
    `      return { status: 201, body: publicOrder(order) };`,
    `      return { status: 201, body: { ...publicOrder(order), note: order.note ?? null } };`,
  );
}
