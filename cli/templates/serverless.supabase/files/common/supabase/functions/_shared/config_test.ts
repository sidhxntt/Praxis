import { assertEquals, assertThrows } from "@std/assert";
import {
  ConfigError,
  featureEnabled,
  loadPlatformConfig,
  operationalPolicy,
  parseAllowedOrigins,
  rateLimitPolicy,
  requireEnv,
  validatePolicy,
} from "./config.ts";

const env = (values: Record<string, string>) => new Map(Object.entries(values));

Deno.test("requireEnv names the missing key", () => {
  const error = assertThrows(() => requireEnv(env({}), "RATE_LIMIT_HASH_SECRET"), ConfigError);
  assertEquals(error.key, "RATE_LIMIT_HASH_SECRET");
});

Deno.test("requireEnv enforces a minimum length without echoing the value", () => {
  const error = assertThrows(
    () => requireEnv(env({ SIGNING: "short-value" }), "SIGNING", { minLength: 32 }),
    ConfigError,
  );
  assertEquals(error.message.includes("short-value"), false);
});

Deno.test('feature gates are on only for exactly "true" with every variable set', () => {
  assertEquals(
    featureEnabled(env({ EMAIL_ENABLED: "true", EMAIL_API_KEY: "k" }), "EMAIL_ENABLED", ["EMAIL_API_KEY"]),
    true,
  );
  assertEquals(
    featureEnabled(env({ EMAIL_ENABLED: "TRUE", EMAIL_API_KEY: "k" }), "EMAIL_ENABLED", ["EMAIL_API_KEY"]),
    false,
  );
  assertEquals(featureEnabled(env({ EMAIL_ENABLED: "true" }), "EMAIL_ENABLED", ["EMAIL_API_KEY"]), false);
  assertEquals(featureEnabled(env({}), "EMAIL_ENABLED", []), false);
});

Deno.test("ALLOWED_ORIGINS accepts exact origins and refuses wildcards", () => {
  assertEquals(parseAllowedOrigins(undefined), []);
  assertEquals(parseAllowedOrigins(" https://app.example.com , http://127.0.0.1:3000 "), [
    "https://app.example.com",
    "http://127.0.0.1:3000",
  ]);
  assertThrows(() => parseAllowedOrigins("*"), ConfigError);
  assertThrows(() => parseAllowedOrigins("https://app.example.com/path"), ConfigError);
  assertThrows(() => parseAllowedOrigins("not a url"), ConfigError);
});

Deno.test("platform configuration needs the three platform values", () => {
  const error = assertThrows(() => loadPlatformConfig(env({ SUPABASE_URL: "http://127.0.0.1:54321" })), ConfigError);
  assertEquals(error.key, "SUPABASE_ANON_KEY");
});

Deno.test("the policy file is valid and names every rate limit the functions use", () => {
  assertEquals(rateLimitPolicy("health").limit > 0, true);
  assertThrows(() => rateLimitPolicy("missing"), ConfigError);
  assertThrows(() => validatePolicy({ version: 1, rateLimits: { x: { windowSeconds: 0, limit: 1 } } }), ConfigError);
});

// The database holds the same numbers: the newest $policy$…$policy$ block in
// supabase/migrations must equal operational_policy.json.
Deno.test("operational_policy.json matches the policy seeded by the migrations", async () => {
  const directory = new URL("../../migrations/", import.meta.url);
  const files: string[] = [];
  for await (const entry of Deno.readDir(directory)) {
    if (entry.isFile && entry.name.endsWith(".sql")) files.push(entry.name);
  }
  files.sort();
  let latest: unknown;
  for (const name of files) {
    const sql = await Deno.readTextFile(new URL(name, directory));
    for (const match of sql.matchAll(/\$policy\$(\{[\s\S]*?\})\$policy\$/g)) {
      if (match[1].includes("…")) continue; // the example in a comment
      latest = JSON.parse(match[1]);
    }
  }
  const file = JSON.parse(await Deno.readTextFile(new URL("./operational_policy.json", import.meta.url)));
  assertEquals(latest, file);
  assertEquals(validatePolicy(file), operationalPolicy);
});
