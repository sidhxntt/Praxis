import { readFile } from "node:fs/promises";
import path from "node:path";
import { ConfigError } from "./errors";

/**
 * Team presets. A configuration file may name one or more base files in an
 * "extends" key, so a team file sets the stack once and each service's file
 * sets only what differs, usually just its name:
 *
 *   team.json            { "projectType": "pro-backend", "pro": { "stack": "go-gin", ... } }
 *   orders/praxis.json   { "extends": "../team.json", "name": "orders" }
 *
 * Bases are read first and the extending file is laid over them: objects merge
 * key by key, and any other value (strings, lists) is replaced. Paths are
 * relative to the file that names them. A base may itself extend another.
 * "extends" and "$schema" never reach the resolved configuration.
 */

type Raw = Record<string, unknown>;

export interface ResolvedPreset {
  config: Raw;
  /** Every file read, bases first, the requested file last. */
  files: string[];
}

function isObject(value: unknown): value is Raw {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Lays `over` on top of `base`: objects merge recursively, everything else is replaced. */
export function mergeConfig(base: Raw, over: Raw): Raw {
  const merged: Raw = { ...base };
  for (const [key, value] of Object.entries(over)) {
    merged[key] = isObject(value) && isObject(merged[key])
      ? mergeConfig(merged[key] as Raw, value)
      : value;
  }
  return merged;
}

function extendsList(value: unknown, where: string): string[] {
  if (value === undefined) return [];
  const list = typeof value === "string" ? [value] : value;
  if (!Array.isArray(list) || list.some((item) => typeof item !== "string" || item.trim() === "")) {
    throw new ConfigError(`"extends" in ${where} must be a file path or a list of file paths`);
  }
  return list as string[];
}

/**
 * Resolves "extends" for a configuration object that is already in memory
 * (the MCP server receives configurations this way). Relative paths resolve
 * against `baseDirectory`.
 */
export async function resolvePresetObject(
  value: unknown,
  baseDirectory: string,
  where = "the configuration",
  chain: string[] = [],
): Promise<ResolvedPreset> {
  if (!isObject(value)) {
    // Not an object: leave it for validateConfig to report.
    return { config: value as Raw, files: [] };
  }
  const { extends: parents, $schema: _schema, ...own } = value;
  let config: Raw = {};
  const files: string[] = [];
  for (const parent of extendsList(parents, where)) {
    const resolved = await resolvePresetFile(path.resolve(baseDirectory, parent), chain);
    config = mergeConfig(config, resolved.config);
    files.push(...resolved.files.filter((file) => !files.includes(file)));
  }
  return { config: mergeConfig(config, own), files };
}

/** Reads a configuration file and every file it extends. */
export async function resolvePresetFile(
  filePath: string,
  chain: string[] = [],
): Promise<ResolvedPreset> {
  const resolved = path.resolve(filePath);
  if (chain.includes(resolved)) {
    throw new ConfigError(
      `"extends" forms a cycle: ${[...chain, resolved].map((file) => path.basename(file)).join(" -> ")}`,
    );
  }
  let text: string;
  try {
    text = await readFile(resolved, "utf8");
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code === "ENOENT" ? "file not found" : String(error);
    const from = chain.length > 0 ? ` (extended from ${chain[chain.length - 1]})` : "";
    throw new ConfigError(`cannot read ${resolved}${from}: ${reason}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new ConfigError(`${resolved} is not valid JSON: ${(error as Error).message}`);
  }
  const result = await resolvePresetObject(parsed, path.dirname(resolved), resolved, [...chain, resolved]);
  return { config: result.config, files: [...result.files, resolved] };
}
