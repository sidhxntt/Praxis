// Cursor pagination through the project's own helpers (src/http/pagination.ts):
// parsePageRequest reads ?limit=&cursor=, decodeCursor rejects an invented one
// with 422, and the service returns { items, nextCursor }.

export default async function apply({ helpers }) {
  helpers.append(
    "src/modules/orders/schemas.ts",
    `
/** What a page cursor carries: the last order on the page. */
export const orderCursorSchema = z.object({ id: z.string().min(1) });

export type OrderCursor = z.output<typeof orderCursorSchema>;
`,
  );

  helpers.replace(
    "src/modules/orders/service.ts",
    `import { OrderNotFoundError } from "./errors.js";`,
    `import { ValidationError } from "../../http/errors.js";
import { encodeCursor, type Page, type PageRequest } from "../../http/pagination.js";
import { OrderNotFoundError } from "./errors.js";`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `import type { CreateOrderInput, PublicOrder, UpdateOrderInput } from "./schemas.js";`,
    `import type { CreateOrderInput, OrderCursor, PublicOrder, UpdateOrderInput } from "./schemas.js";`,
  );
  helpers.replace(
    "src/modules/orders/service.ts",
    `    list(userId: string): PublicOrder[] {
      return orders.list((order) => order.userId === userId).map(publicOrder);
    },`,
    `    list(userId: string, page: PageRequest<OrderCursor>): Page<PublicOrder> {
      const mine = orders.list((order) => order.userId === userId);
      const after = page.cursor === undefined ? 0 : mine.findIndex((order) => order.id === page.cursor?.id) + 1;
      if (page.cursor !== undefined && after === 0) throw new ValidationError({ cursor: ["The cursor is not valid. Use the nextCursor of the previous page."] });
      const items = mine.slice(after, after + page.limit);
      const last = items.at(-1);
      return {
        items: items.map(publicOrder),
        nextCursor: after + page.limit < mine.length && last !== undefined ? encodeCursor({ id: last.id }) : null,
      };
    },`,
  );

  helpers.replace(
    "src/modules/orders/routes.ts",
    `import { parse } from "../../http/validation.js";`,
    `import { parsePageRequest } from "../../http/pagination.js";
import { parse } from "../../http/validation.js";`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    `import { createOrderSchema, updateOrderSchema } from "./schemas.js";`,
    `import { createOrderSchema, orderCursorSchema, updateOrderSchema } from "./schemas.js";`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    `  router.get("/orders", requireAuth(config), (_request, response) => {
    response.json({ items: service.list(principalOf(response).id) });
  });`,
    `  router.get("/orders", requireAuth(config), (request, response) => {
    response.json(service.list(principalOf(response).id, parsePageRequest(request.query, orderCursorSchema)));
  });`,
  );
}
