// Broken on purpose: the redirect answers 200 with the target in the body
// instead of a 302 with a Location header.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/links.js",
    "      return { status: 302, headers: { location: link.target }, body: undefined };",
    "      return { status: 200, body: { target: link.target } };",
  );
}
