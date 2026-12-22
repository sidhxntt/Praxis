import { Router } from "express";
import { abilityOf, type Authorizer } from "../../http/middleware/authorize.js";
import { parse } from "../../http/validation.js";
import { roleParamsSchema, userParamsSchema } from "./schemas.js";
import type { RolesService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   GET    /api/v1/admin                          200 { status: "authorized" }   (read Admin)
 *   GET    /api/v1/users/{userId}/roles           200 { userId, roles }          (own, or admin)
 *   PUT    /api/v1/users/{userId}/roles/{role}    200 { userId, roles }          (admin)
 *   DELETE /api/v1/users/{userId}/roles/{role}    200 { userId, roles }          (admin)
 *
 * Every route needs `Authorization: Bearer <token>` (401 without one); what
 * the caller may do is decided by src/http/policy.ts (403 `forbidden`).
 */
export function createRolesRoutes(service: RolesService, authorization: Authorizer): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.get("/admin", ...authorization.can("read", "Admin"), (_request, response) => {
    response.json({ status: "authorized" });
  });

  router.get("/users/:userId/roles", ...authorization.signedIn(), async (request, response) => {
    const { userId } = parse(userParamsSchema, request.params);
    response.json(await service.list(abilityOf(response), userId));
  });

  router.put("/users/:userId/roles/:role", ...authorization.signedIn(), async (request, response) => {
    const { userId, role } = parse(roleParamsSchema, request.params);
    response.json(await service.grant(abilityOf(response), userId, role));
  });

  router.delete("/users/:userId/roles/:role", ...authorization.signedIn(), async (request, response) => {
    const { userId, role } = parse(roleParamsSchema, request.params);
    response.json(await service.revoke(abilityOf(response), userId, role));
  });

  return router;
}
