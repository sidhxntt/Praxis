// The create handler counts the attempt before it validates the body.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    'import { requireUser } from "../auth.js";',
    'import { requireUser } from "../auth.js";\nimport { countCreate } from "./order-rate-limit.js";',
  );
  helpers.replace(
    "src/features/orders.js",
    `      const user = requireUser(ctx);
      const { item, quantity, priceCents } = ctx.body ?? {};`,
    `      const user = requireUser(ctx);
      countCreate(user.id);
      const { item, quantity, priceCents } = ctx.body ?? {};`,
  );
}
