// The flags feature (feature-flags): the deployment's flags, for a signed-in
// client to adapt its UI. Gate server code with isFlagEnabled("<name>") from
// convex/_shared/flags.ts. No table: flags are deployment configuration.
import { v } from "convex/values";
import { featureFlags } from "../_shared/flags";

export const flagsView = v.record(v.string(), v.boolean());

export function currentFlags(): Record<string, boolean> {
  return featureFlags();
}
