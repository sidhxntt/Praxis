import { ConflictError, NotFoundError, UnauthorizedError } from "../../http/errors.js";

/** Register: the email already has an account (409). */
export class EmailTakenError extends ConflictError {
  constructor() {
    super("An account with this email already exists.", "email_taken");
  }
}

/** Login: unknown email or wrong password, deliberately indistinguishable (401). */
export class InvalidCredentialsError extends UnauthorizedError {
  constructor() {
    super("The email or password is incorrect.", "invalid_credentials");
  }
}

/** The token is valid but its user no longer exists (404). */
export class UserNotFoundError extends NotFoundError {
  constructor() {
    super("The signed-in user no longer exists.", "user_not_found");
  }
}
