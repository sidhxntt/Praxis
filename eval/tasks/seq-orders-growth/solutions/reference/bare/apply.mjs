// The sequence's reference is the state the repository is in after all eight
// steps. A dry run applies it once, at the end, instead of step by step.

export default async function apply() {
  return { note: "cumulative: the state after step 8" };
}
