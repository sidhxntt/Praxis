import type { Auth } from "convex/server";
import { customCtx, customMutation, customQuery } from "convex-helpers/server/customFunctions";
import { mutation, query } from "../_generated/server";
import { fail } from "./failures";

/** The member who calls, by the login provider's own id. */
export async function requireMember(ctx: { auth: Auth }): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw fail("SIGN_IN", "Sign in to use the toolshed.");
  return identity.subject;
}

const withMember = customCtx(async (ctx: { auth: Auth }) => ({ memberId: await requireMember(ctx) }));

export const memberQuery = customQuery(query, withMember);
export const memberMutation = customMutation(mutation, withMember);
