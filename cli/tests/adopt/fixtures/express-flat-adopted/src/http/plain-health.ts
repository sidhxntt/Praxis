import { Router } from "express";

/** GET /health, plain text: the check the present hosting uses. The probes of health.ts are beside it. */
export function createPlainHealthRouter(): Router {
  const router = Router();
  router.get("/health", (_request, response) => {
    response.send("ok");
  });
  return router;
}
