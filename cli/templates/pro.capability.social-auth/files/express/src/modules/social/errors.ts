import { AppError, NotFoundError, UnauthorizedError } from "../../http/errors.js";

/** The provider is not one this API knows, or it has no client ID and secret (404). */
export class UnknownProviderError extends NotFoundError {
  constructor() {
    super("This sign-in provider is unknown or not configured.", "unknown_provider");
  }
}

/** The callback could not be tied to a sign-in this API started, or the provider refused it (401). */
export class SocialSignInFailedError extends UnauthorizedError {
  constructor(message = "The sign-in could not be completed. Start it again.") {
    super(message, "social_sign_in_failed");
  }
}

/** The provider could not be reached or answered unexpectedly (502). */
export class ProviderUnavailableError extends AppError {
  constructor(options: { cause?: unknown } = {}) {
    super(502, "provider_unavailable", "The sign-in provider is not reachable right now. Try again later.", options);
  }
}
