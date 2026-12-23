// Validates the only Supabase values a browser bundle may carry: the project
// URL and the publishable key (`sb_publishable_…`, or the legacy anon key).
// A secret or service-role key is refused here, so it can never ship to a
// browser by mistake: those keys belong in Edge Functions only.

export class SupabaseEnvError extends Error {
  /**
   * @param {string} key the environment variable to set
   * @param {string} message
   */
  constructor(key, message) {
    super(message);
    this.name = "SupabaseEnvError";
    this.key = key;
  }
}

/** @param {string} key */
function jwtRole(key) {
  const parts = key.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    return typeof payload.role === "string" ? payload.role : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {{ url?: string | null, publishableKey?: string | null }} values
 * @param {{ url: string, publishableKey: string }} names the environment variable names, so errors name the key to set
 * @returns {{ url: string, publishableKey: string }}
 */
export function readSupabaseEnv(values, names) {
  const url = values.url?.trim();
  if (!url) {
    throw new SupabaseEnvError(names.url, `Missing ${names.url}. Set it to your Supabase project URL (see .env.example).`);
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new SupabaseEnvError(names.url, `${names.url} must be a URL such as https://<project-ref>.supabase.co.`);
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new SupabaseEnvError(names.url, `${names.url} must use https outside local development.`);
  }

  const publishableKey = values.publishableKey?.trim();
  if (!publishableKey) {
    throw new SupabaseEnvError(
      names.publishableKey,
      `Missing ${names.publishableKey}. Set it to the project's publishable (anon) key.`,
    );
  }
  // A JWT key must be the anon role; any other role (the service role) bypasses row level security.
  if (publishableKey.startsWith("sb_secret_") || !["anon", "authenticated"].includes(jwtRole(publishableKey) ?? "anon")) {
    throw new SupabaseEnvError(
      names.publishableKey,
      `${names.publishableKey} holds a secret or service-role key. Use the publishable (anon) key; secret keys belong in Edge Functions only.`,
    );
  }
  return { url: parsed.origin, publishableKey };
}
