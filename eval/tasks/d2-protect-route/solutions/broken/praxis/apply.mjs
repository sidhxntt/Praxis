// Broken on purpose: the endpoint asks for a token but still totals every
// user's orders, so the leak it was meant to close is still there.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    "const all = orders.list((order) => order.userId === userId);",
    "void userId;\n      const all = orders.list();",
  );
}
