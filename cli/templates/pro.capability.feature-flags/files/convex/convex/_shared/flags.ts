// Feature flags (feature-flags). FEATURE_FLAGS is the same on every Praxis
// stack: a comma-separated list such as "new-checkout=true, beta-search=false".
// Names are 1 to 64 letters, digits, dots, underscores or hyphens; values are
// true/false, 1/0 or t/f in the spellings Go's strconv.ParseBool accepts. Each
// deployment holds its own value (npx convex env set FEATURE_FLAGS ...), so a
// flag can be on in development and off in production.
//
// A malformed entry fails with config_missing and the log names FEATURE_FLAGS,
// rather than silently turning a flag off.
import { optionalEnv } from "./config";
import { AppError } from "./errors";
import { logEvent } from "./observability";

export const FLAG_NAME = /^[A-Za-z0-9._-]{1,64}$/;
const TRUE_VALUES = new Set(["1", "t", "T", "TRUE", "true", "True"]);
const FALSE_VALUES = new Set(["0", "f", "F", "FALSE", "false", "False"]);

/** Parses FEATURE_FLAGS; an empty or missing value defines no flags. Throws on a malformed entry. */
export function parseFeatureFlags(raw: string | undefined): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  for (const item of (raw ?? "").split(",")) {
    const entry = item.trim();
    if (!entry) continue;
    const separator = entry.indexOf("=");
    const name = (separator < 0 ? entry : entry.slice(0, separator)).trim();
    const value = separator < 0 ? "" : entry.slice(separator + 1).trim();
    if (separator < 0 || !FLAG_NAME.test(name) || (!TRUE_VALUES.has(value) && !FALSE_VALUES.has(value))) {
      throw new Error(`FEATURE_FLAGS entry "${entry}" must look like name=true or name=false`);
    }
    flags[name] = TRUE_VALUES.has(value);
  }
  return flags;
}

/** The deployment's flags. */
export function featureFlags(): Record<string, boolean> {
  try {
    return parseFeatureFlags(optionalEnv("FEATURE_FLAGS"));
  } catch (error) {
    logEvent({ fn: "flags", event: "config_invalid", requestId: null, elapsedMs: null, key: "FEATURE_FLAGS", detail: (error as Error).message });
    throw new AppError("config_missing", "Server configuration is incomplete.");
  }
}

/** Whether a flag is on; a flag FEATURE_FLAGS does not name is off. */
export function isFlagEnabled(name: string): boolean {
  return featureFlags()[name] === true;
}
