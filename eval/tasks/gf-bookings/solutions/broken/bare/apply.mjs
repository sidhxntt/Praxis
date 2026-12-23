// Broken on purpose: cancelling an already cancelled booking answers 200 again
// instead of 409.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/features/bookings.js",
    `      if (booking.status === "cancelled") throw conflict("this booking is already cancelled");\n`,
    "",
  );
}
