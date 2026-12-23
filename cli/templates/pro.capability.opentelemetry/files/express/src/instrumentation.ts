import { existsSync } from "node:fs";
import { register as registerLoaderThread } from "node:module";
import { register as registerInThread, supportsSyncHooks } from "import-in-the-middle/register-hooks.mjs";
import { ConfigError, loadConfig } from "./config/index.js";
import { startTelemetry } from "./platform/telemetry.js";

/**
 * The second entry point of the composition root: Node loads it with
 * `--import` before src/server.ts, so OpenTelemetry can patch Express, http
 * and pg before the application imports them.
 *
 *   node --import ./dist/instrumentation.js dist/server.js      (npm start, the image)
 *   tsx watch --import ./src/instrumentation.ts src/server.ts   (npm run dev)
 *
 * It reads the same typed configuration as src/server.ts and starts nothing
 * else; src/server.ts registers the SDK with the lifecycle, which flushes it
 * on shutdown.
 */

// Modules the app imports as ES modules (Express among them) are patched through Node's module
// hooks: in-thread on the Node.js versions that run them correctly (24.11.1 and later), otherwise
// on the loader thread. CommonJS requires (pg, pino) are patched without them.
if (supportsSyncHooks()) registerInThread();
else registerLoaderThread("import-in-the-middle/hook.mjs", import.meta.url);

if (process.argv[2] !== "healthcheck") {
  if (existsSync(".env")) process.loadEnvFile(".env");
  try {
    startTelemetry(loadConfig(process.env).telemetry);
  } catch (error) {
    // src/server.ts reports configuration errors the same way.
    console.error(error instanceof ConfigError ? error.message : error);
    process.exit(1);
  }
}
