import { createClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./supabase-env.js";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write. Next.js inlines NEXT_PUBLIC_
// values only where they are read by their literal names, as below.
/** @type {import("@supabase/supabase-js").SupabaseClient | undefined} */
let client;

export function getSupabase() {
  if (!client) {
    const env = readSupabaseEnv(
      {
        url: process.env.NEXT_PUBLIC_SUPABASE_URL,
        publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      },
      { url: "NEXT_PUBLIC_SUPABASE_URL", publishableKey: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" },
    );
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
