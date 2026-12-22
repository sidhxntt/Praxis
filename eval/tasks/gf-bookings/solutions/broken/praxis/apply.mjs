// Broken on purpose: cancelling an already cancelled booking answers 200 again
// instead of 409.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/modules/bookings/service.ts",
    `      if (booking.status === "cancelled") throw new BookingAlreadyCancelledError();\n`,
    "",
  );
  // Keep the unused error out of the imports, so the result still type-checks.
  helpers.replace(
    "src/modules/bookings/service.ts",
    `import { BookingAlreadyCancelledError, BookingNotFoundError } from "./errors.js";`,
    `import { BookingNotFoundError } from "./errors.js";`,
  );
}
