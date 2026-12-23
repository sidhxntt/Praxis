// Mounts the links module. Sign-up and sign-in come from the project's auth
// module, so the solution is the feature and nothing else.

export default async function apply({ helpers }) {
  helpers.mountPraxisModule("links", "createLinksRouter");
  if (helpers.exists("praxis.architecture.json")) {
    const record = JSON.parse(helpers.read("praxis.architecture.json"));
    if (Array.isArray(record.features) && !record.features.includes("links")) {
      record.features = [...record.features, "links"].sort();
      helpers.write("praxis.architecture.json", `${JSON.stringify(record, null, 2)}\n`);
    }
  }
}
