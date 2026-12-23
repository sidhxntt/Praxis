// Every create field is checked, unknown fields are refused, and nothing is
// written when the body is invalid.

const VALIDATION = `      const body = ctx.body ?? {};
      const unknown = Object.keys(body).filter((field) => !["item", "quantity", "priceCents"].includes(field));
      if (unknown.length > 0) throw unprocessable("validation failed", Object.fromEntries(unknown.map((field) => [field, ["This field is not accepted."]])));
      const { item, quantity, priceCents } = body;
      if (typeof item !== "string" || item.trim() === "" || item.trim().length > 120) throw unprocessable("validation failed", { item: ["Use 1 to 120 characters."] });
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw unprocessable("validation failed", { quantity: ["Use a whole number between 1 and 100."] });
      if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 10_000_000) throw unprocessable("validation failed", { priceCents: ["Use a whole number of cents between 0 and 10000000."] });`;

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    `      const { item, quantity, priceCents } = ctx.body ?? {};
      if (typeof item !== "string" || item.trim() === "") throw unprocessable("validation failed", { item: ["Enter an item."] });
      if (!Number.isInteger(quantity)) throw unprocessable("validation failed", { quantity: ["Enter a whole number."] });
      if (!Number.isInteger(priceCents)) throw unprocessable("validation failed", { priceCents: ["Enter a whole number of cents."] });`,
    VALIDATION,
  );
}
