import { describe, expect, it } from "vitest";
import { formatPrice } from "./money.js";
import type { OrderRow } from "./repository.js";
import { newOrder, orderId } from "./schemas.js";
import { createOrdersService } from "./service.js";

describe("orders module", () => {
  it("formats cents", () => {
    expect(formatPrice(1999)).toBe("19.99");
  });

  it("closes an order that exists", async () => {
    const row: OrderRow = { id: 1, title: "Paper", price: 5, status: "open" };
    const service = createOrdersService({
      orders: {
        listFor: async () => [row],
        findById: async (id) => (id === 1 ? row : null),
        create: async () => row,
        setStatus: async (_id, status) => ({ ...row, status }),
      },
    });
    expect(await service.close(1)).toEqual({ id: 1, title: "Paper", price: "0.05", status: "closed" });
    await expect(service.close(2)).rejects.toMatchObject({ status: 404, message: "no such order" });
  });

  it("checks the body and the id as before", () => {
    expect(() => newOrder({ title: "No price" })).toThrow("title and price are required");
    expect(orderId("abc")).toBe(0);
  });
});
