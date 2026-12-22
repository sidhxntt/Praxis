import type { RequestHandler, Response } from "express";
import { ForbiddenError } from "../errors.js";
import { defineAbilityFor, type Action, type AppAbility, type Subjects } from "../policy.js";
import { principalOf, requireAuth, type AuthConfig } from "./auth.js";

/**
 * Fine-grained authorization: the policy in src/http/policy.ts, enforced per
 * request. The caller's roles are read on every request (not stored in the
 * token), so granting or revoking a role takes effect on the next request.
 *
 *   const authorization = createAuthorization(deps);          // src/modules/roles/index.ts
 *   router.get("/reports", ...authorization.can("read", "Report"), handler);
 *   router.get("/orders/:id", ...authorization.signedIn(), async (request, response) => {
 *     // per object, in the service: abilityOf(response).can("read", subject("Order", order))
 *   });
 *
 * It fails closed: no token is a 401, a subject the policy does not grant is a
 * 403 `forbidden`, and an error while reading the roles is a 500, never a pass.
 */

/** The roles a user holds now; the roles module reads them from user_roles. */
export type RolesOf = (userId: string) => Promise<readonly string[]>;

export interface Authorizer {
  /** A signed-in caller; abilityOf(response) is then available to the handler. */
  signedIn(): RequestHandler[];
  /** A signed-in caller whom the policy lets perform `action` on `subject` (of any instance). */
  can(action: Action, subject: Subjects): RequestHandler[];
}

export function createAuthorizer(options: { auth: AuthConfig; rolesOf: RolesOf }): Authorizer {
  const authenticate = requireAuth(options.auth);
  const loadAbility: RequestHandler = async (_request, response, next) => {
    if (response.locals.ability) return next();
    const principal = principalOf(response);
    response.locals.ability = defineAbilityFor({ id: principal.id, roles: await options.rolesOf(principal.id) });
    next();
  };
  return {
    signedIn: () => [authenticate, loadAbility],
    can: (action, subject) => [
      authenticate,
      loadAbility,
      (_request, response, next) => {
        assertCan(abilityOf(response), action, subject);
        next();
      },
    ],
  };
}

/** What the caller may do, loaded by an Authorizer's middleware for this request. */
export function abilityOf(response: Response): AppAbility {
  const ability = response.locals.ability as AppAbility | undefined;
  // A route that reads the ability without the middleware is a programming error, so it fails closed.
  if (!ability) throw new ForbiddenError();
  return ability;
}

/** Throws a 403 `forbidden` unless the ability allows `action` on `subject`. */
export function assertCan(ability: AppAbility, action: Action, subject: Subjects): void {
  if (!ability.can(action, subject)) throw new ForbiddenError();
}
