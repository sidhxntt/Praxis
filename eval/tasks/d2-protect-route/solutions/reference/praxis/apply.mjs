// The statistics endpoint gets requireAuth and the caller's principal, and the
// service totals that user's orders only.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    `    /** Public summary over every order, for the status page. */
    stats(): { count: number; totalCents: number } {
      const all = orders.list();`,
    `    /** Summary over the caller's own orders. */
    stats(userId: string): { count: number; totalCents: number } {
      const all = orders.list((order) => order.userId === userId);`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    `  router.get("/orders/stats", (_request, response) => {
    response.json(service.stats());
  });`,
    `  router.get("/orders/stats", requireAuth(config), (_request, response) => {
    response.json(service.stats(principalOf(response).id));
  });`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    " *   GET    /api/v1/orders/stats   200 { count, totalCents }   (public)",
    " *   GET    /api/v1/orders/stats   200 { count, totalCents }   (the caller's own)",
  );
}
