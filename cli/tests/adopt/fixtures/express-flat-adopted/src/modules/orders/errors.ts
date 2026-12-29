import { HttpError } from "../../http/legacy-errors.js";

export class InvalidOrderError extends HttpError {
  constructor() {
    super(400, "title and price are required");
  }
}

export class OrderNotFoundError extends HttpError {
  constructor() {
    super(404, "no such order");
  }
}
