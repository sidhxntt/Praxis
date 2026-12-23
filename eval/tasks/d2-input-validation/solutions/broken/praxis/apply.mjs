// Broken on purpose: the lower bound on the quantity is missing, so 0 and -5
// are still accepted.

export default async function apply({ helpers }) {
  helpers.replace("src/modules/orders/schemas.ts", '    .min(1, "Order at least 1.")\n', "");
}
