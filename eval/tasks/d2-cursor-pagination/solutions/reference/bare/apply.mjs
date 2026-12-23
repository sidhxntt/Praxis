// Cursor pagination on the list endpoint: ?limit=&cursor=, oldest first, the
// cursor an opaque base64url of the last id on the page.

const HANDLER = `  {
    method: "GET",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const limit = ctx.query.limit === undefined ? 20 : Number(ctx.query.limit);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw unprocessable("validation failed", { limit: ["Use a whole number between 1 and 100."] });
      let cursor = null;
      if (ctx.query.cursor !== undefined) {
        try {
          cursor = JSON.parse(Buffer.from(String(ctx.query.cursor), "base64url").toString("utf8")).id;
        } catch {
          cursor = null;
        }
        if (typeof cursor !== "string") throw unprocessable("validation failed", { cursor: ["The cursor is not valid."] });
      }
      const page = orders.page({ limit, cursor, filter: (order) => order.userId === user.id });
      if (page.invalidCursor) throw unprocessable("validation failed", { cursor: ["The cursor is not valid."] });
      return {
        status: 200,
        body: {
          items: page.items.map(publicOrder),
          nextCursor: page.nextCursor === null ? null : Buffer.from(JSON.stringify({ id: page.nextCursor }), "utf8").toString("base64url"),
        },
      };
    },
  },`;

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `  {
    method: "GET",
    path: "/api/v1/orders",
    handler: (ctx) => {
      const user = requireUser(ctx);
      return { status: 200, body: { items: orders.all((order) => order.userId === user.id).map(publicOrder) } };
    },
  },`,
    HANDLER,
  );
}
