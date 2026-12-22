// Broken on purpose: the lower bound on the quantity is missing, so 0 and -5
// are still accepted.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    "if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100)",
    "if (!Number.isInteger(quantity) || quantity > 100)",
  );
}
