// The fix: read through the ownership check the other handlers use.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `    handler: (ctx) => {
      requireUser(ctx);
      const order = orders.get(ctx.params.id);
      if (!order) throw notFound("order not found");
      return { status: 200, body: publicOrder(order) };
    },`,
    `    handler: (ctx) => ({ status: 200, body: publicOrder(own(requireUser(ctx), ctx.params.id)) }),`,
  );
}
