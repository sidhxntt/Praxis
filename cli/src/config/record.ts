import { readFileSync } from "node:fs";
import path from "node:path";
import { PraxisConfig, RUN_TIME_KEYS } from "./legacy";
import { asConfigV4, resolveModuleIds } from "./resolver";
import { PraxisConfigV4, SCHEMA_VERSION_4 } from "./v4";

let cachedVersion: string | undefined;

/** The version of the running CLI, read from its package.json. */
export function praxisVersion(): string {
  if (cachedVersion) return cachedVersion;
  // src/config and dist/config both sit two levels below the package root.
  const manifest = JSON.parse(
    readFileSync(path.resolve(__dirname, "../../package.json"), "utf8"),
  ) as { version?: unknown };
  if (typeof manifest.version !== "string") {
    throw new Error("Unable to read the Praxis version from package.json");
  }
  cachedVersion = manifest.version;
  return cachedVersion;
}

/**
 * Where the JSON Schema for a record written by `version` is published. The
 * file ships in the npm package (schema/praxis.config.schema.json), so the URL
 * is pinned to the version that wrote the record; `praxiflow schema` prints
 * the same document offline.
 */
export function configSchemaUrl(version: string = praxisVersion()): string {
  return `https://unpkg.com/praxiflow@${version}/schema/praxis.config.schema.json`;
}

/**
 * The intent record written to praxis.config.json, always schema version 4:
 * a "$schema" reference for editors and agents, the schema version, the
 * Praxis version that wrote it, the choices in canonical form, no run-time
 * flags, and the resolved module IDs (resolveModuleIds) last. Accepts a
 * version 4 record or an engine view; a 1.x configuration is normalised.
 */
export function toConfigRecord(
  config: PraxisConfig | PraxisConfigV4,
  version: string = praxisVersion(),
): Record<string, unknown> {
  const choices = asConfigV4(config);
  const record: Record<string, unknown> = {
    $schema: configSchemaUrl(version),
    schemaVersion: SCHEMA_VERSION_4,
    praxisVersion: version,
  };
  for (const [key, value] of Object.entries(choices)) {
    if (key === "$schema" || PROVENANCE_KEYS.includes(key)) continue;
    if ((RUN_TIME_KEYS as readonly string[]).includes(key)) continue;
    if (value === undefined) continue;
    record[key] = value;
  }
  // Provenance: the modules this Praxis version resolves, in composition order.
  record.modules = resolveModuleIds(choices);
  return record;
}

const PROVENANCE_KEYS: readonly string[] = ["schemaVersion", "praxisVersion", "modules", "fingerprints"];

/** Removes run-time flags from a loaded configuration and reports which were present. */
export function stripRunTimeKeys<T extends Record<string, unknown>>(
  value: T,
): { config: T; ignored: Array<{ key: string; value: unknown }> } {
  const ignored: Array<{ key: string; value: unknown }> = [];
  const config = { ...value };
  for (const key of RUN_TIME_KEYS) {
    if (key in config) {
      ignored.push({ key, value: config[key] });
      delete config[key];
    }
  }
  return { config, ignored };
}
