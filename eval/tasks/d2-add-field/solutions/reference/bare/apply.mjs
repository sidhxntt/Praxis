// The note: accepted on create and on PATCH, returned everywhere, null when
// the order has none.

const NOTE_CHECK = `const note = (value) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.length > 280) throw unprocessable("validation failed", { note: ["Use at most 280 characters."] });
  return value;
};
`;

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    "export const publicOrder = (order) => ({",
    `${NOTE_CHECK}
export const publicOrder = (order) => ({`,
  );
  helpers.replace(
    "src/features/orders.js",
    "  status: order.status,\n  createdAt: order.createdAt,",
    "  status: order.status,\n  note: order.note ?? null,\n  createdAt: order.createdAt,",
  );
  helpers.replace(
    "src/features/orders.js",
    `      const order = orders.insert({ userId: user.id, item: item.trim(), quantity, priceCents, status: "pending" });`,
    `      const order = orders.insert({ userId: user.id, item: item.trim(), quantity, priceCents, status: "pending", note: note(ctx.body?.note) });`,
  );
  helpers.replace(
    "src/features/orders.js",
    `      const status = ctx.body?.status;
      if (!STATUSES.includes(status)) throw unprocessable("validation failed", { status: [\`Use one of \${STATUSES.join(", ")}.\`] });
      return { status: 200, body: publicOrder(orders.update(order.id, { status })) };`,
    `      const changes = {};
      if (ctx.body?.status !== undefined) {
        if (!STATUSES.includes(ctx.body.status)) throw unprocessable("validation failed", { status: [\`Use one of \${STATUSES.join(", ")}.\`] });
        changes.status = ctx.body.status;
      }
      if ("note" in (ctx.body ?? {})) changes.note = note(ctx.body.note);
      if (Object.keys(changes).length === 0) throw unprocessable("validation failed", { _: ["Send a status or a note."] });
      return { status: 200, body: publicOrder(orders.update(order.id, changes)) };`,
  );
}
