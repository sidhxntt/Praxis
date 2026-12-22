// Broken on purpose: the counters are kept under one key, so every user shares
// one allowance.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/routes.ts",
    "keyGenerator: (_request, response) => principalOf(response).id,",
    'keyGenerator: () => "all-users",',
  );
}
