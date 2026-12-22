// Broken on purpose: the ownership check answers 403, which still tells the
// caller that the order exists.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `import { notFound, unprocessable } from "../http.js";`,
    `import { forbidden, notFound, unprocessable } from "../http.js";`,
  );
  helpers.replace(
    "src/features/orders.js",
    `  if (!order || order.userId !== user.id) throw notFound("order not found");`,
    `  if (!order) throw notFound("order not found");
  if (order.userId !== user.id) throw forbidden("this order belongs to another user");`,
  );
}
