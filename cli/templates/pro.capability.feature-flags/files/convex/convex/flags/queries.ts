// Transport: the flags this deployment sets, for the signed-in client.
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { currentFlags, flagsView } from "./handler";

// @praxis:auth user
export const list = query({
  args: {},
  returns: flagsView,
  handler: async (ctx) => {
    await requireUser(ctx);
    return currentFlags();
  },
});
