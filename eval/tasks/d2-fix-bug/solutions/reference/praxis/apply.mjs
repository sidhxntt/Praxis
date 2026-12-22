// The fix: read through the ownership check the other service functions use.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    `    get(userId: string, id: string): PublicOrder {
      void userId;
      const order = orders.findById(id);
      if (!order) throw new OrderNotFoundError();
      return publicOrder(order);
    },`,
    `    get(userId: string, id: string): PublicOrder {
      return publicOrder(own(userId, id));
    },`,
  );
}
