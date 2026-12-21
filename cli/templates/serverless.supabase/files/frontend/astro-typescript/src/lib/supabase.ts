import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./supabase-env";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write. Astro exposes PUBLIC_
// variables to the browser, so never give a secret one that prefix.
let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (!client) {
    const env = readSupabaseEnv(
      {
        url: import.meta.env.PUBLIC_SUPABASE_URL as string | undefined,
        publishableKey: import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY as string | undefined,
      },
      { url: "PUBLIC_SUPABASE_URL", publishableKey: "PUBLIC_SUPABASE_PUBLISHABLE_KEY" },
    );
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
