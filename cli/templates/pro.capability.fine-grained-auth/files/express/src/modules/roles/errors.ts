import { NotFoundError } from "../../http/errors.js";

/** Granting a role to a user that does not exist (404). */
export class RoleUserNotFoundError extends NotFoundError {
  constructor() {
    super("The user does not exist.", "user_not_found");
  }
}
