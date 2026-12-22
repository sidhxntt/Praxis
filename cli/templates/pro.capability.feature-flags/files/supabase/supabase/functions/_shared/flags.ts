// Feature flags for Edge Functions: the public.feature_flags table, with
// FEATURE_FLAGS ("name=true,other=false") overriding it per environment, as on
// every Praxis stack. A flag that is not set anywhere is off.

import { ConfigError, type EnvSource, optionalEnv } from "./config.ts";

const FLAG_NAME = /^[a-z][a-z0-9_.-]{0,63}$/;

/** Parses FEATURE_FLAGS: comma-separated name=true|false pairs. */
export function parseFeatureFlags(raw: string | undefined, key = "FEATURE_FLAGS"): Map<string, boolean> {
  const flags = new Map<string, boolean>();
  if (!raw?.trim()) return flags;
  for (const entry of raw.split(",").map((item) => item.trim()).filter(Boolean)) {
    const [name, value] = entry.split("=").map((part) => part?.trim());
    if (!name || !FLAG_NAME.test(name) || (value !== "true" && value !== "false")) {
      throw new ConfigError(key, `${key} entries must be name=true or name=false.`);
    }
    flags.set(name, value === "true");
  }
  return flags;
}

export function envFlags(env: EnvSource): Map<string, boolean> {
  return parseFeatureFlags(optionalEnv(env, "FEATURE_FLAGS"));
}

/** Reads public.feature_flags: a supabase-js client's `from(...).select(...)`. */
export type FlagQuery = () => PromiseLike<{ data: Array<{ key: string; enabled: boolean }> | null; error: unknown }>;

export interface Flags {
  isEnabled(name: string): Promise<boolean>;
}

/** Flags from the table (read once per instance), with the environment's overrides first. */
export function createFlags(query: FlagQuery, overrides: Map<string, boolean>): Flags {
  let table: Promise<Map<string, boolean>> | undefined;
  const load = () =>
    table ??= Promise.resolve(query()).then(({ data, error }) => {
      if (error) throw error;
      return new Map((data ?? []).map((row) => [row.key, row.enabled]));
    });
  return {
    async isEnabled(name) {
      if (overrides.has(name)) return overrides.get(name)!;
      try {
        return (await load()).get(name) ?? false;
      } catch {
        table = undefined;
        return false;
      }
    },
  };
}
