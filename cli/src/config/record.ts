import { readFileSync } from "node:fs";
import path from "node:path";
import { resolveModules } from "./resolver";
import {
  CURRENT_SCHEMA_VERSION,
  PraxisConfig,
  RUN_TIME_KEYS,
} from "./schema";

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
 * The intent record written to praxis.config.json: a "$schema" reference for
 * editors and agents, the current schema version, the Praxis version that
 * wrote it, the choices, no run-time flags, and the resolved module list.
 */
export function toConfigRecord(
  config: PraxisConfig,
  version: string = praxisVersion(),
  modules: readonly string[] = resolveModules(config),
): Record<string, unknown> {
  const record: Record<string, unknown> = {
    $schema: configSchemaUrl(version),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    praxisVersion: version,
  };
  for (const [key, value] of Object.entries(config)) {
    if (key === "$schema" || PROVENANCE_KEYS.includes(key)) continue;
    if ((RUN_TIME_KEYS as readonly string[]).includes(key)) continue;
    if (value === undefined) continue;
    record[key] = value;
  }
  // Provenance: the template modules this Praxis version composed, in order.
  record.modules = [...modules];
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
