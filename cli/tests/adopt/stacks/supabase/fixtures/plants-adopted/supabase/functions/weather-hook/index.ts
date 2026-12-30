import { serviceClient } from "../_shared/clients.ts";
import { denoEnv, loadPlatformConfig } from "../_shared/config.ts";
import { handleWeather } from "./handler.ts";

const env = denoEnv();

if (import.meta.main) {
  Deno.serve((request) =>
    handleWeather(request, {
      key: env.get("WEATHER_HOOK_KEY"),
      admin: () => serviceClient(loadPlatformConfig(env)),
    })
  );
}
