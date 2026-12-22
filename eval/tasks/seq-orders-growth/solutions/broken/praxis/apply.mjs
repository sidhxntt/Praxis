// Broken on purpose: the upper bound of the date range is read from `from`, so
// a range never matches anything created after the lower bound.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/orders/service.ts",
    "          if (to !== undefined && created > to) return false;",
    "          if (to !== undefined && from !== undefined && created > from) return false;",
  );
}
