import { createClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./supabase-env.js";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write. Vite exposes VITE_ variables
// to the browser, so never give a secret one that prefix.
/** @type {import("@supabase/supabase-js").SupabaseClient | undefined} */
let client;

export function getSupabase() {
  if (!client) {
    const env = readSupabaseEnv(
      {
        url: import.meta.env.VITE_SUPABASE_URL,
        publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      { url: "VITE_SUPABASE_URL", publishableKey: "VITE_SUPABASE_PUBLISHABLE_KEY" },
    );
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
