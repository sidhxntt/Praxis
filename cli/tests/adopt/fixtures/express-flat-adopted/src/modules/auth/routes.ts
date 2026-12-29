import { Router, type RequestHandler } from "express";
import { NotSignedInError } from "./errors.js";
import type { AuthService } from "./service.js";
// @praxis:imports

/** POST /api/login: 200 { token }, or 401 for an unknown user. */
export function createAuthRoutes(service: AuthService): Router {
  const router = Router();

  // @praxis:endpoints

  router.post("/login", async (request, response) => {
    response.json({ token: await service.signIn(String(request.body?.email)) });
  });

  return router;
}

export function createRequireUser(service: AuthService): RequestHandler {
  return (request, response, next) => {
    const id = service.userOf(request.headers.authorization?.replace(/^Bearer /, "") ?? "");
    if (id === undefined) throw new NotSignedInError();
    response.locals.userId = id;
    next();
  };
}
