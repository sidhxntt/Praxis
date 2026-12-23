// Start the job from the application's startup hook.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/app.js",
    'import { orderRoutes } from "./features/orders.js";',
    'import { orderRoutes } from "./features/orders.js";\nimport { startOrderExpiry } from "./features/order-expiry.js";',
  );
  helpers.replace(
    "src/app.js",
    "export const start = async () => {};",
    `export const start = async (app) => {
  const expiry = startOrderExpiry();
  app.ready.onShutdown = expiry.stop;
};`,
  );
}
