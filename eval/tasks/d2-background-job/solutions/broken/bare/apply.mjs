// Broken on purpose: the job ignores the window and expires every pending
// order on its first tick.

export default async function apply({ helpers }) {
  helpers.replace("src/features/order-expiry.js", "const cutoff = now - ttlSeconds() * 1000;", "const cutoff = now;");
}
