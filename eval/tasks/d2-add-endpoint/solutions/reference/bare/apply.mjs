// Registers the receipt route in the route table.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/app.js",
    'import { orderRoutes } from "./features/orders.js";',
    'import { orderRoutes } from "./features/orders.js";\nimport { receiptRoutes } from "./features/receipts.js";',
  );
  helpers.replace(
    "src/app.js",
    "export const routes = [...authRoutes, ...orderRoutes];",
    "export const routes = [...authRoutes, ...receiptRoutes, ...orderRoutes];",
  );
}
