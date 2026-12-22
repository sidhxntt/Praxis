import { existsSync } from "node:fs";
import path from "node:path";
import { apiClientDirectory } from "../composer/compose";
import { isFullstackView, PraxisConfig } from "../config/legacy";
import { generateClient } from "../lifecycle/client/openapi";

/** The backend's OpenAPI contract, from the root of a full-stack server project. */
export const API_CONTRACT = "backend/openapi/openapi.yaml";

/**
 * Where the typed client of a full-stack server project (Express, Django or
 * Gin beside a frontend) is written, relative to the project root, or
 * undefined for every other project. A serverless frontend uses its
 * platform's own client instead.
 */
export function apiClientPath(config: PraxisConfig): string | undefined {
  if (!isFullstackView(config)) return undefined;
  if (config.projectType !== "pro-backend" && !config.backend) return undefined;
  return `frontend/${apiClientDirectory(config)}`;
}

/**
 * Writes the frontend's typed API client from the backend's committed
 * contract (spec 8.2), exactly as `praxiflow client backend/openapi/openapi.yaml
 * --out frontend/<dir>` run from the project root writes it, so the root's
 * api:client script and CI's staleness check reproduce it byte for byte.
 */
export async function writeApiClient(staging: string, config: PraxisConfig): Promise<void> {
  const out = apiClientPath(config);
  if (!out || !existsSync(path.join(staging, API_CONTRACT))) return;
  await generateClient({ input: API_CONTRACT, outDir: out, cwd: staging, force: true });
}
