import { ConflictError, NotFoundError } from "../../http/errors.js";

/** No link with this slug (404). */
export class LinkNotFoundError extends NotFoundError {
  constructor() {
    super("This link does not exist.", "link_not_found");
  }
}

/** The slug is already in use (409). */
export class SlugTakenError extends ConflictError {
  constructor() {
    super("This slug is already taken.", "slug_taken");
  }
}
