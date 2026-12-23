import { z } from "zod";
import { ROLES } from "../../http/policy.js";

/**
 * Request and response shapes of the roles module (openapi/openapi.yaml has
 * the same contract as UserRoles and the userId and role parameters).
 */

const userId = z.uuid({ error: "Use a user id (a UUID)." });

export const userParamsSchema = z.object({ userId });

export const roleParamsSchema = z.object({
  userId,
  role: z.enum(ROLES, { error: `Use one of the roles: ${ROLES.join(", ")}.` }),
});

/** A user's role assignments as the API returns them. */
export interface UserRoles {
  userId: string;
  roles: string[];
}
