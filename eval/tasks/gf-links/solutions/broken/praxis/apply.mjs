// Broken on purpose: the redirect answers 200 with the target in the body
// instead of a 302 with a Location header.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/links/routes.ts",
    "    response.redirect(302, service.visit(String(request.params.slug)));",
    "    response.json({ target: service.visit(String(request.params.slug)) });",
  );
}
