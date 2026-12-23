// Broken on purpose: the job ignores the window and expires every pending
// order on its first tick.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    "      const cutoff = now - ttlSeconds * 1000;",
    "      void ttlSeconds;\n      const cutoff = now;",
  );
}
