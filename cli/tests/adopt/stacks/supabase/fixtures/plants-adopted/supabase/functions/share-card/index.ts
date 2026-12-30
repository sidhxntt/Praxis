import { serviceClient } from "../_shared/clients.ts";
import { denoEnv, loadPlatformConfig } from "../_shared/config.ts";
import { handleCard } from "./handler.ts";

const env = denoEnv();

if (import.meta.main) {
  Deno.serve((request) =>
    handleCard(request, {
      base: env.get("CARD_BASE_URL") ?? "https://plants.example.com",
      admin: () => serviceClient(loadPlatformConfig(env)),
    })
  );
}
