// The defect the task is about: reading one order looks the id up without
// checking who owns it.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    `    get(userId: string, id: string): PublicOrder {
      return publicOrder(own(userId, id));
    },`,
    `    get(userId: string, id: string): PublicOrder {
      void userId;
      const order = orders.findById(id);
      if (!order) throw new OrderNotFoundError();
      return publicOrder(order);
    },`,
  );
}
