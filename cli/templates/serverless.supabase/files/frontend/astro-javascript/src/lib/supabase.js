import { createClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./supabase-env.js";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write. Astro exposes PUBLIC_
// variables to the browser, so never give a secret one that prefix.
/** @type {import("@supabase/supabase-js").SupabaseClient | undefined} */
let client;

export function getSupabase() {
  if (!client) {
    const env = readSupabaseEnv(
      {
        url: import.meta.env.PUBLIC_SUPABASE_URL,
        publishableKey: import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      },
      { url: "PUBLIC_SUPABASE_URL", publishableKey: "PUBLIC_SUPABASE_PUBLISHABLE_KEY" },
    );
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
