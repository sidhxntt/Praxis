// Broken on purpose: the ownership check answers 403, which still tells the
// caller that the order exists.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    `import { OrderNotFoundError } from "./errors.js";`,
    `import { ForbiddenError } from "../../http/errors.js";
import { OrderNotFoundError } from "./errors.js";`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `    const order = orders.findById(id);
    if (!order || order.userId !== userId) throw new OrderNotFoundError();
    return order;`,
    `    const order = orders.findById(id);
    if (!order) throw new OrderNotFoundError();
    if (order.userId !== userId) throw new ForbiddenError("This order belongs to another user.");
    return order;`,
  );
}
