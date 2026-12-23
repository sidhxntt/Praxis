// The receipt as a Praxis endpoint: a service function and a route at the
// module's endpoint anchor, the way `praxiflow add endpoint` writes one.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    "    /** Public summary over every order, for the status page. */",
    `    /** The caller's order, totalled. */
    receipt(userId: string, id: string): { orderId: string; item: string; quantity: number; priceCents: number; totalCents: number; currency: string } {
      const order = own(userId, id);
      return {
        orderId: order.id,
        item: order.item,
        quantity: order.quantity,
        priceCents: order.priceCents,
        totalCents: order.priceCents * order.quantity,
        currency: "EUR",
      };
    },

    /** Public summary over every order, for the status page. */`,
  );
  helpers.insertBefore(
    "src/modules/orders/routes.ts",
    "// @praxis:endpoints",
    `router.get("/orders/:id/receipt", requireAuth(config), (request, response) => {
  response.json(service.receipt(principalOf(response).id, String(request.params.id)));
});
`,
  );
}
