// Broken on purpose: the counters are kept under one key, so every user shares
// one allowance.

export default async function apply({ helpers }) {
  helpers.replace("src/features/orders.js", "countCreate(user.id);", 'countCreate("all-users");');
}
