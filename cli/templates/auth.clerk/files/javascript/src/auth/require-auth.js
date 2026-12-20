import { clerkMiddleware, getAuth } from "@clerk/express";

const clerk = clerkMiddleware();

// A malformed or forged bearer token makes Clerk throw while decoding it.
// That is the caller's fault, so answer 401 instead of letting the error
// handler turn it into a 500. Configuration errors still reach the handler.
function isTokenError(error) {
  return error instanceof SyntaxError
    || (error instanceof Error && /token|jwt|jws|signature/i.test(`${error.name} ${error.message}`));
}

export function clerkAuth(request, response, next) {
  const done = (error) => {
    if (error !== undefined && isTokenError(error)) {
      response.status(401).json({ error: "Unauthorized" });
      return;
    }
    next(error);
  };
  Promise.resolve(clerk(request, response, done)).catch(done);
}

export function requireAuth(request, response, next) {
  if (!getAuth(request).userId) return response.status(401).json({ error: "Unauthorized" });
  next();
}
