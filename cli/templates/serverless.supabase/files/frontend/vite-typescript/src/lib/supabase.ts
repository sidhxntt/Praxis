/// <reference types="vite/client" />
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readSupabaseEnv } from "./supabase-env";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write. Vite exposes VITE_ variables
// to the browser, so never give a secret one that prefix.
let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (!client) {
    const env = readSupabaseEnv(
      {
        url: import.meta.env.VITE_SUPABASE_URL as string | undefined,
        publishableKey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
      },
      { url: "VITE_SUPABASE_URL", publishableKey: "VITE_SUPABASE_PUBLISHABLE_KEY" },
    );
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
