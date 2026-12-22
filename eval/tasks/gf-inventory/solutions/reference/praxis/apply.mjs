// Mounts the inventory module. Nothing else is needed: sign-up and sign-in come
// from the project's auth module, and retried reservations are handled by the
// Idempotency-Key middleware the application already runs.

export default async function apply({ helpers }) {
  helpers.mountPraxisModule("inventory", "createInventoryRouter");
  if (helpers.exists("praxis.architecture.json")) {
    const record = JSON.parse(helpers.read("praxis.architecture.json"));
    if (Array.isArray(record.features) && !record.features.includes("inventory")) {
      record.features = [...record.features, "inventory"].sort();
      helpers.write("praxis.architecture.json", `${JSON.stringify(record, null, 2)}\n`);
    }
  }
}
