// Broken on purpose: a full page reports no cursor, so page two is unreachable.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/orders.js",
    "nextCursor: page.nextCursor === null ? null : Buffer.from(JSON.stringify({ id: page.nextCursor }), \"utf8\").toString(\"base64url\"),",
    "nextCursor: null,",
  );
}
