// The bare shape's orders baseline: the shared kit (server, HTTP layer, store,
// auth) plus the feature files of this overlay.

export default async function apply({ helpers }) {
  helpers.kit("bare-kit");
  return { kit: "bare-kit", feature: "orders" };
}
