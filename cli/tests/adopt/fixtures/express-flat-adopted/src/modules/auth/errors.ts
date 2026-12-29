import { HttpError } from "../../http/legacy-errors.js";

export class UnknownUserError extends HttpError {
  constructor() {
    super(401, "unknown user");
  }
}

export class NotSignedInError extends HttpError {
  constructor() {
    super(401, "sign in first");
  }
}
