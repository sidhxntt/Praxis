import { ConflictError, NotFoundError } from "../../http/errors.js";

/** The order does not exist, or belongs to another user (404 either way). */
export class OrderNotFoundError extends NotFoundError {
  constructor() {
    super("This order does not exist.", "order_not_found");
  }
}

/** Cancelling an order that is already cancelled (409). */
export class OrderAlreadyCancelledError extends ConflictError {
  constructor() {
    super("This order is already cancelled.", "order_already_cancelled");
  }
}
