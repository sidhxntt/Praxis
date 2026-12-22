// The job in the Praxis layout: a service function that does the work, a job in
// src/jobs, and the composition root starting it and stopping it in the
// shutdown steps. `expired` is added to the statuses the API reports, while the
// PATCH schema still accepts only the three a client may set.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `export const STATUSES = ["pending", "paid", "cancelled"] as const;`,
    `/** What a client may set with PATCH. */
export const STATUSES = ["pending", "paid", "cancelled"] as const;

/** Every status an order can have; \`expired\` is set by the expiry job only. */
export const ORDER_STATUSES = [...STATUSES, "expired"] as const;`,
  );
  helpers.replace(
    "src/modules/orders/schemas.ts",
    `  status: (typeof STATUSES)[number];`,
    `  status: (typeof ORDER_STATUSES)[number];`,
  );

  helpers.replace(
    "src/modules/orders/service.ts",
    `    /** Public summary over every order, for the status page. */`,
    `    /**
     * Sets every pending order older than \`ttlSeconds\` to \`expired\`, and
     * returns how many changed. Called by src/jobs/order-expiry.ts.
     */
    expireStale(ttlSeconds: number, now = Date.now()): number {
      const cutoff = now - ttlSeconds * 1000;
      let expired = 0;
      for (const order of orders.list((row) => row.status === "pending")) {
        if (Date.parse(order.createdAt) <= cutoff) {
          orders.update(order.id, { status: "expired" });
          expired += 1;
        }
      }
      return expired;
    },

    /** Public summary over every order, for the status page. */`,
  );

  // The window is a setting, so it goes through config/, the only place that
  // reads the environment.
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config",
    `ORDER_TTL_SECONDS: withDefault(integer(1, 30 * 24 * 3_600), 900),`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-shape",
    `/** Orders (src/modules/orders) and the job that expires them. */
orders: { ttlSeconds: number };`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-values",
    `orders: { ttlSeconds: env.ORDER_TTL_SECONDS },`,
  );

  helpers.replace(
    "src/server.ts",
    "// @praxis:imports",
    `import { startOrderExpiry } from "./jobs/order-expiry.js";
// @praxis:imports`,
  );
  helpers.insertBefore(
    "src/server.ts",
    "// @praxis:platform",
    `const orderExpiry = startOrderExpiry({ logger, ttlSeconds: config.orders.ttlSeconds });
`,
  );
  helpers.insertBefore(
    "src/server.ts",
    "// @praxis:shutdown",
    `{ name: "order-expiry", run: async () => { orderExpiry.stop(); } },`,
  );
}
