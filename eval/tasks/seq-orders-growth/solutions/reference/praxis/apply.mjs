// The sequence's reference is the state the repository is in after all eight
// steps: the module files replaced by the version that has every change.
// Retry-safe creation needs nothing here, because the application already runs
// the Idempotency-Key middleware.

export default async function apply() {
  return { note: "cumulative: the state after step 8" };
}
