// The two identities a function works with:
//
//   userClient(request, config)  anon key + the caller's Authorization header.
//                                Row level security applies; use it to resolve
//                                the caller and for anything the caller may do.
//   serviceClient(config)        the service-role key. Bypasses row level
//                                security; use it only for the single
//                                privileged step, after the caller is known.
//
// The service-role key exists only in Edge Functions. It is never sent to a
// browser or app and never appears in frontend code.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PlatformConfig } from "./config.ts";

const serverOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
} as const;

export function userClient(request: Request, config: PlatformConfig): SupabaseClient {
  const authorization = request.headers.get("authorization");
  return createClient(config.supabaseUrl, config.anonKey, {
    ...serverOptions,
    global: { headers: authorization ? { Authorization: authorization } : {} },
  });
}

export function serviceClient(config: PlatformConfig): SupabaseClient {
  return createClient(config.supabaseUrl, config.serviceRoleKey, serverOptions);
}
