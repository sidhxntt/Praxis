// Broken on purpose: the Idempotency-Key middleware is not mounted, so a
// retried reservation is made twice and the stock drops twice.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/app.ts",
    `  app.use(idempotency({
    store: deps.idempotency,
    ttlSeconds: config.idempotency.ttlSeconds,
    lockSeconds: config.idempotency.lockSeconds,
  }));`,
    `  void idempotency; // the Idempotency-Key middleware is not mounted`,
  );
}
