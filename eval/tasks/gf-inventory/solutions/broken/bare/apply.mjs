// Broken on purpose: the idempotency store is written but never read, so a
// retried reservation is made twice and the stock drops twice.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/inventory.js",
    "        if (stored) return stored.response;\n",
    "",
  );
}
