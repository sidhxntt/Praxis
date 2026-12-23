// A greenfield arm starts from an empty repository, so the reference solution
// brings the whole application: the shared kit plus this task's feature.

export default async function apply({ helpers }) {
  helpers.kit("bare-kit");
  return { kit: "bare-kit", feature: "inventory" };
}
