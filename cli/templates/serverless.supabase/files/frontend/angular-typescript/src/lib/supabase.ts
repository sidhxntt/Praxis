import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnvironment } from "../environments/supabase.environment";
import { readSupabaseEnv } from "./supabase-env";

// The browser client: the project URL and the publishable key only. Row level
// security decides what it can read and write.
let client: SupabaseClient | undefined;

export function getSupabase(): SupabaseClient {
  if (!client) {
    const env = readSupabaseEnv(supabaseEnvironment, {
      url: "supabaseEnvironment.url (src/environments/supabase.environment.ts)",
      publishableKey: "supabaseEnvironment.publishableKey (src/environments/supabase.environment.ts)",
    });
    client = createClient(env.url, env.publishableKey);
  }
  return client;
}
