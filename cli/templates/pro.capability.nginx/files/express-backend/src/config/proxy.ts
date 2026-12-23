import { ConfigError, type AppConfig } from "./index.js";

/**
 * nginx sits in front of this API (ops/nginx.conf, the nginx service in
 * docker-compose.yml and k8s/base/nginx.yaml). Every request then arrives from
 * nginx, so without TRUSTED_PROXIES the API would see nginx as the client: one
 * rate-limit bucket shared by every caller, and the X-Request-ID nginx forwards
 * ignored. Production refuses to start that way; development keeps running.
 */
export function assertProxyTrusted(config: AppConfig): void {
  if (!config.isProduction || config.http.trustedProxies !== false) return;
  throw new ConfigError(
    "TRUSTED_PROXIES",
    "must name the proxy in front of the API in production (nginx is selected): a hop count such as 1, or its addresses or subnets such as 10.0.0.0/8; otherwise rate limits count every client as nginx",
  );
}
