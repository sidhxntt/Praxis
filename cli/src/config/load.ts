import { readFile } from "node:fs/promises";
import path from "node:path";
import { praxisVersion, stripRunTimeKeys } from "./record";
import { resolveModules } from "./resolver";
import { PraxisConfig, validateConfig } from "./schema";

export interface LoadedConfig {
  config: PraxisConfig;
  /** Things the person should know about the file, such as ignored keys. */
  notes: string[];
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
): Promise<LoadedConfig> {
  const resolved = path.resolve(filePath);
  try {
    const parsed = JSON.parse(await readFile(resolved, "utf8")) as unknown;
    const normalized = normalizeSchemaV1(parsed);
    if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) {
      return { config: validateConfig(normalized), notes: [] };
    }
    const { config, ignored } = stripRunTimeKeys(normalized as Record<string, unknown>);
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
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to load configuration ${resolved}: ${detail}`);
  }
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
