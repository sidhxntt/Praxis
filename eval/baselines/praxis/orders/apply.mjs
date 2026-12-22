// The Praxis shape's orders baseline: mount the module at the router anchor,
// and record the feature in the architecture record the way the project's own
// generator does, so the starting state is the one a Praxis user would have.

export default async function apply({ helpers }) {
  helpers.mountPraxisModule("orders", "createOrdersRouter");
  if (helpers.exists("praxis.architecture.json")) {
    const record = JSON.parse(helpers.read("praxis.architecture.json"));
    if (Array.isArray(record.features) && !record.features.includes("orders")) {
      record.features = [...record.features, "orders"].sort();
      helpers.write("praxis.architecture.json", `${JSON.stringify(record, null, 2)}\n`);
    }
  }
  return { module: "orders" };
}
