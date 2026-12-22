// Broken on purpose: the "another page exists" test compares the page with its
// own limit, which is never true, so a full page reports no cursor and page two
// is unreachable. It still type-checks, so the failure is a wrong answer.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    "nextCursor: after + page.limit < mine.length && last !== undefined ? encodeCursor({ id: last.id }) : null,",
    "nextCursor: items.length > page.limit && last !== undefined ? encodeCursor({ id: last.id }) : null,",
  );
}
