// Transport: who the caller is allowed to be. `me` answers any signed-in
// caller; `roles` only a caller holding access:read (requirePermission first).
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { requirePermission } from "../_shared/permissions";
import { accessOf, accessView, roleTable, roleTableView } from "./handler";

// @praxis:auth user
export const me = query({
  args: {},
  returns: accessView,
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return accessOf(user);
  },
});

// @praxis:auth user
export const roles = query({
  args: {},
  returns: roleTableView,
  handler: async (ctx) => {
    await requirePermission(ctx, "access:read");
    return roleTable();
  },
});
