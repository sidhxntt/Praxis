import { formatPrice } from "./money.js";

test("formats cents", () => {
  expect(formatPrice(1999)).toBe("19.99");
});
