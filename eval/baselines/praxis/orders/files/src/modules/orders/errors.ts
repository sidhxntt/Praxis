import { NotFoundError } from "../../http/errors.js";

/** The order does not exist, or belongs to another user (404 either way). */
export class OrderNotFoundError extends NotFoundError {
  constructor() {
    super("This order does not exist.", "order_not_found");
  }
}
