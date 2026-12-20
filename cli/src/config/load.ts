import path from "node:path";
import { resolvePresetFile } from "./preset";
import { isProCapability, resolveProCapabilities } from "./pro";
import { praxisVersion, stripRunTimeKeys } from "./record";
import { resolveModules } from "./resolver";
import { CURRENT_SCHEMA_VERSION, PraxisConfig, validateConfig } from "./schema";

export interface LoadedConfig {
  config: PraxisConfig;
  /** Things the person should know about the file, such as ignored keys. */
  notes: string[];
}

export interface ReadConfigOptions {
  /**
   * Applied to the resolved file before validation: the CLI lays the
   * positional name and answer flags over the file here.
   */
  prepare?: (config: Record<string, unknown>) => Record<string, unknown>;
}

export async function loadConfigFile(filePath: string): Promise<PraxisConfig> {
  return (await readConfigFile(filePath)).config;
}

/**
 * Reads and validates a configuration file. Run-time flags saved by older
 * versions (installDependencies, initializeGit) are dropped: they belong to
 * the run, so `--no-install` and `--no-git` decide them now.
 */
export async function readConfigFile(
  filePath: string,
  runningVersion: string = praxisVersion(),
  options: ReadConfigOptions = {},
): Promise<LoadedConfig> {
  const resolved = path.resolve(filePath);
  try {
    // Follows "extends", so a team preset and a per-service file load as one.
    const { config: parsed } = await resolvePresetFile(resolved);
    const normalized = normalizeSchemaV1(parsed);
    if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
      return { config: validateConfig(normalized), notes: [] };
    }
    const stripped = stripRunTimeKeys(normalized as Record<string, unknown>);
    const { ignored } = stripped;
    const config = completePartialConfig(
      options.prepare ? options.prepare(stripped.config) : stripped.config,
    );
    const notes: string[] = [];
    for (const { key, value } of ignored) {
      if (value === false) {
        const flag = key === "installDependencies" ? "--no-install" : "--no-git";
        notes.push(
          `Ignored "${key}": false from the file; it is a per-run choice now. Pass ${flag} to skip it.`,
        );
      }
    }
    const validated = validateConfig(config);
    if (validated.praxisVersion && validated.praxisVersion !== runningVersion) {
      notes.push(
        `This configuration was written by Praxis ${validated.praxisVersion}; you are running ${runningVersion}. For an identical result run npx praxiflow@${validated.praxisVersion}.`,
      );
    }
    if (validated.modules) {
      const resolved = resolveModules(validated);
      if (JSON.stringify(resolved) !== JSON.stringify(validated.modules)) {
        const added = resolved.filter((id) => !validated.modules!.includes(id));
        const removed = validated.modules.filter((id) => !resolved.includes(id));
        const changes = [
          added.length ? `adds ${added.join(", ")}` : "",
          removed.length ? `drops ${removed.join(", ")}` : "",
        ].filter(Boolean).join(" and ") || "orders them differently";
        notes.push(
          `The recorded modules differ from what Praxis ${runningVersion} resolves for these choices: it ${changes}. The project will be generated with the modules resolved now.`,
        );
      }
    }
    return { config: validated, notes };
  } catch (error) {
    // Keep the error's class (and its valid values) for machine-readable output.
    if (error instanceof Error) {
      error.message = `Unable to load configuration ${resolved}: ${error.message}`;
      throw error;
    }
    throw new Error(`Unable to load configuration ${resolved}: ${String(error)}`);
  }
}

/**
 * Fills what a partial (preset) file may leave out: the schema version, and
 * the resolved Pro capabilities, which follow from the requested ones.
 */
export function completePartialConfig(
  config: Record<string, unknown>,
): Record<string, unknown> {
  let completed = config;
  if (completed.schemaVersion === undefined) {
    completed = { ...completed, schemaVersion: CURRENT_SCHEMA_VERSION };
  }
  const pro = completed.pro;
  if (
    completed.projectType === "pro-backend" &&
    pro && typeof pro === "object" && !Array.isArray(pro) &&
    Array.isArray((pro as Record<string, unknown>).requestedCapabilities) &&
    (pro as Record<string, unknown>).resolvedCapabilities === undefined
  ) {
    const requested = (pro as Record<string, unknown>).requestedCapabilities as unknown[];
    if (requested.every(isProCapability)) {
      completed = {
        ...completed,
        pro: { ...(pro as Record<string, unknown>), resolvedCapabilities: resolveProCapabilities(requested) },
      };
    }
  }
  return completed;
}

function normalizeSchemaV1(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input)) return input;
  const value = input as Record<string, unknown>;
  if (value.schemaVersion !== 1) return input;

  let normalized = value;
  if (
    value.backend
    && typeof value.backend === "object"
    && !Array.isArray(value.backend)
    && !("cache" in value.backend)
  ) {
    normalized = {
      ...normalized,
      backend: { ...(value.backend as Record<string, unknown>), cache: "none" },
    };
  }
  if (
    value.frontend
    && typeof value.frontend === "object"
    && !Array.isArray(value.frontend)
    && !("ui" in value.frontend)
  ) {
    normalized = {
      ...normalized,
      frontend: {
        ...(value.frontend as Record<string, unknown>),
        ui: { mode: "starter" },
      },
    };
  }
  return normalized;
}
