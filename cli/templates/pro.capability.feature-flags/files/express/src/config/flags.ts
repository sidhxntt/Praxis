/**
 * Feature flag settings (the feature-flags capability), read once by
 * loadConfig in src/config/index.ts.
 *
 * FEATURE_FLAGS is the same on every Praxis stack: a comma-separated list such
 * as "new-checkout=true, beta-search=false". Names are 1 to 64 letters, digits,
 * dots, underscores or hyphens; values are what Go's strconv.ParseBool accepts
 * (true/false, 1/0, t/f in any of its spellings). A malformed entry stops
 * startup with the entry named.
 */

export interface FlagsConfig {
  /** Flag name -> its value for every subject. */
  definitions: Readonly<Record<string, boolean>>;
}

export const FLAG_NAME = /^[A-Za-z0-9._-]{1,64}$/;

const TRUE_VALUES = new Set(["1", "t", "T", "TRUE", "true", "True"]);
const FALSE_VALUES = new Set(["0", "f", "F", "FALSE", "false", "False"]);

/** Throws the ConfigError naming `key`; passed in by loadConfig. */
type Fail = (key: string, detail: string) => never;

/** Parses FEATURE_FLAGS; an empty or missing value defines no flags. */
export function parseFeatureFlags(raw: string | undefined, fail: Fail): FlagsConfig {
  const definitions: Record<string, boolean> = {};
  for (const item of (raw ?? "").split(",")) {
    const entry = item.trim();
    if (!entry) continue;
    const separator = entry.indexOf("=");
    const name = (separator < 0 ? entry : entry.slice(0, separator)).trim();
    if (separator < 0 || !FLAG_NAME.test(name)) fail("FEATURE_FLAGS", `entry "${entry}" must look like name=true`);
    const value = entry.slice(separator + 1).trim();
    if (TRUE_VALUES.has(value)) definitions[name] = true;
    else if (FALSE_VALUES.has(value)) definitions[name] = false;
    else fail("FEATURE_FLAGS", `entry "${entry}" needs a true or false value`);
  }
  return { definitions };
}
