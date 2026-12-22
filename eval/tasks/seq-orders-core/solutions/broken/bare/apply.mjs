// Broken on purpose: the status filter is parsed and then ignored, so a
// filtered list answers with every order of the caller. The earlier steps are
// untouched, which is what a sequence is meant to catch: the last change
// quietly breaks the contract.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    "        filter: (order) => order.userId === user.id && (status === undefined || order.status === status),",
    "        filter: (order) => order.userId === user.id,",
  );
}
