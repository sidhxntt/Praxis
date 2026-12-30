import { userClient } from "../_shared/clients.ts";
import { denoEnv, loadPlatformConfig } from "../_shared/config.ts";
import { handleReport } from "./handler.ts";

const env = denoEnv();

if (import.meta.main) {
  Deno.serve((request) => handleReport(request, { client: () => userClient(request, loadPlatformConfig(env)), today: () => new Date() }));
}
