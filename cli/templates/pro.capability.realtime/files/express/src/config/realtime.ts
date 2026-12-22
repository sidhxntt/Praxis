/**
 * Realtime settings (the realtime capability), read once by loadConfig in
 * src/config/index.ts.
 */

export interface RealtimeConfig {
  /**
   * WEBSOCKET_ORIGINS: host patterns ("localhost:3000", "app.example.com",
   * "*.example.com") whose pages may open a WebSocket, as on the Go stack. Empty
   * means only pages served from the API's own host.
   */
  origins: string[];
}

/** Throws the ConfigError naming `key`; passed in by loadConfig. */
type Fail = (key: string, detail: string) => never;

const HOST_PATTERN = /^[A-Za-z0-9*.-]+(:\d{1,5})?$/;

export function readRealtimeConfig(raw: string | undefined, options: { isProduction: boolean; fail: Fail }): RealtimeConfig {
  const origins = (raw ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      // Accept a full origin too ("https://app.example.com") and keep its host, which is what is compared.
      const host = /^https?:\/\//i.test(item) ? item.replace(/^https?:\/\//i, "").replace(/\/+$/, "") : item;
      if (!HOST_PATTERN.test(host))
        options.fail("WEBSOCKET_ORIGINS", `has "${item}", which is not a host pattern such as app.example.com or localhost:3000`);
      return host.toLowerCase();
    });
  // A bare * lets any website open sockets with its visitors' cookies (cross-site WebSocket hijacking).
  if (options.isProduction && origins.some((pattern) => /^\*(:\*)?$/.test(pattern) || pattern === "*:*")) {
    options.fail("WEBSOCKET_ORIGINS", 'must list explicit hosts in production; "*" is refused');
  }
  return { origins };
}
