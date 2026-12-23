import path from "node:path";
import { isCapability, resolveCapabilities } from "./capabilities";
import { LEGACY_SCHEMA_VERSION, PraxisConfig } from "./legacy";
import { isLegacyConfig, legacyNotices, normalizeConfig } from "./normalize";
import { resolvePresetFile } from "./preset";
import { praxisVersion, stripRunTimeKeys } from "./record";
import { resolveModuleIds, resolveModules } from "./resolver";
import { isConfigV4Like, PraxisConfigV4, SCHEMA_VERSION_4 } from "./v4";
import { toEngineConfig } from "./view";
import { ConfigError } from "./errors";

export interface LoadedConfig {
  /** The engine view of the configuration (config/view.ts). */
  config: PraxisConfig;
  /** The same configuration as a schema version 4 record. */
  configV4: PraxisConfigV4;
  /**
   * Things the person should know about the file: ignored keys, what Praxis
   * 2.0 changed in a 1.x configuration, a different writing version.
   */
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
 * Reads and validates a configuration file of any supported schema version.
 * Run-time flags saved by older versions (installDependencies, initializeGit)
 * are dropped: they belong to the run, so `--no-install` and `--no-git`
 * decide them now.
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
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new ConfigError("configuration must be an object");
    }
    const stripped = stripRunTimeKeys(parsed as Record<string, unknown>);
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
    const { config: configV4, notices } = normalizeConfig(config);
    // The file's own 1.x choices earn their notices even when answer flags
    // were laid over it (prepare turns it into version 4 first).
    for (const notice of [...legacyNotices(stripped.config), ...notices]) {
      if (!notes.includes(notice)) notes.push(notice);
    }
    const view = toEngineConfig(configV4);
    if (configV4.praxisVersion && configV4.praxisVersion !== runningVersion) {
      notes.push(
        `This configuration was written by Praxis ${configV4.praxisVersion}; you are running ${runningVersion}. For an identical result run npx praxiflow@${configV4.praxisVersion}.`,
      );
    }
    const note = modulesNote(config, configV4, runningVersion);
    if (note) notes.push(note);
    return { config: view, configV4, notes };
  } catch (error) {
    // Keep the error's class (and its valid values) for machine-readable output.
    if (error instanceof Error) {
      error.message = `Unable to load configuration ${resolved}: ${error.message}`;
      throw error;
    }
    throw new ConfigError(`Unable to load configuration ${resolved}: ${String(error)}`);
  }
}

/**
 * When the file records modules, says how they differ from what this version
 * resolves. A version 4 record lists module IDs (resolveModuleIds); a 1.x
 * record lists the 1.x template modules, which 2.0 composes in its own order,
 * so those are compared as a set.
 */
function modulesNote(raw: Record<string, unknown>, config: PraxisConfigV4, runningVersion: string): string | undefined {
  const recorded = config.modules;
  if (!recorded) return undefined;
  const legacy = isLegacyConfig(raw);
  const resolved = legacy ? resolveModules(config) : resolveModuleIds(config);
  const same = legacy
    ? resolved.length === recorded.length && resolved.every((id) => recorded.includes(id))
    : JSON.stringify(resolved) === JSON.stringify(recorded);
  if (same) return undefined;
  const added = resolved.filter((id) => !recorded.includes(id));
  const removed = recorded.filter((id) => !resolved.includes(id));
  const changes = [
    added.length ? `adds ${added.join(", ")}` : "",
    removed.length ? `drops ${removed.join(", ")}` : "",
  ].filter(Boolean).join(" and ") || "orders them differently";
  return `The recorded modules differ from what Praxis ${runningVersion} resolves for these choices: it ${changes}. The project will be generated with the modules resolved now.`;
}

/**
 * Fills what a partial (preset) file may leave out: the schema version (4
 * for a record with "shape", 3 for a 1.x one), and the resolved 1.x Pro
 * capabilities, which follow from the requested ones. A version 4 record may
 * leave its resolved capabilities out; validation computes them.
 */
export function completePartialConfig(
  config: Record<string, unknown>,
): Record<string, unknown> {
  let completed = config;
  if (completed.schemaVersion === undefined) {
    completed = {
      ...completed,
      schemaVersion: isConfigV4Like(completed) ? SCHEMA_VERSION_4 : LEGACY_SCHEMA_VERSION,
    };
  }
  const pro = completed.pro;
  if (
    completed.projectType === "pro-backend" &&
    pro && typeof pro === "object" && !Array.isArray(pro) &&
    Array.isArray((pro as Record<string, unknown>).requestedCapabilities) &&
    (pro as Record<string, unknown>).resolvedCapabilities === undefined
  ) {
    const requested = (pro as Record<string, unknown>).requestedCapabilities as unknown[];
    if (requested.every(isCapability)) {
      completed = {
        ...completed,
        pro: { ...(pro as Record<string, unknown>), resolvedCapabilities: resolveCapabilities(requested) },
      };
    }
  }
  return completed;
}
