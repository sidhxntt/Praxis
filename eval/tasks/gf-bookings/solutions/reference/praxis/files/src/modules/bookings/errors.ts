import { ConflictError, NotFoundError } from "../../http/errors.js";

/** The booking does not exist, or belongs to another user (404 either way). */
export class BookingNotFoundError extends NotFoundError {
  constructor() {
    super("This booking does not exist.", "booking_not_found");
  }
}

/** Cancelling a booking that is already cancelled (409). */
export class BookingAlreadyCancelledError extends ConflictError {
  constructor() {
    super("This booking is already cancelled.", "booking_already_cancelled");
  }
}
