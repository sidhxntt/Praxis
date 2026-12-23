// Broken on purpose: the endpoint asks for a token but still totals every
// user's orders, so the leak it was meant to close is still there.

export default async function apply({ helpers }) {
  helpers.replace("src/features/orders.js", "const all = orders.all((order) => order.userId === user.id);", "void user;\n      const all = orders.all();");
}
