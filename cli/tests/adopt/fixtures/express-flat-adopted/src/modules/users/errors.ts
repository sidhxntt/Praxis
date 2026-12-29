import { HttpError } from "../../http/legacy-errors.js";

export class InvalidEmailError extends HttpError {
  constructor() {
    super(400, "email is not valid");
  }
}

export class EmailTakenError extends HttpError {
  constructor() {
    super(409, "email is taken");
  }
}
