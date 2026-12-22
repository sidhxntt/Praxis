// The statistics endpoint requires a token and counts the caller's orders only.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `    handler: () => {
      const all = orders.all();`,
    `    handler: (ctx) => {
      const user = requireUser(ctx);
      const all = orders.all((order) => order.userId === user.id);`,
  );
}
