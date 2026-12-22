// The defect the task is about: reading one order looks the id up without
// checking who owns it.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `    handler: (ctx) => ({ status: 200, body: publicOrder(own(requireUser(ctx), ctx.params.id)) }),`,
    `    handler: (ctx) => {
      requireUser(ctx);
      const order = orders.get(ctx.params.id);
      if (!order) throw notFound("order not found");
      return { status: 200, body: publicOrder(order) };
    },`,
  );
}
