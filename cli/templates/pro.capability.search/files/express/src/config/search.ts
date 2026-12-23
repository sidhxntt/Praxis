/**
 * Search settings (the search capability), read once by loadConfig in
 * src/config/index.ts.
 */

export interface SearchConfig {
  /** The Elasticsearch node, without credentials. */
  url: string;
  /** user:password from the URL, when it carries them. */
  basicAuth: { username: string; password: string } | undefined;
  /** An Elasticsearch API key (the base64 "id:key" form Elastic Cloud shows). */
  apiKey: string | undefined;
  /** Longest a single request, the readiness check included, may take. */
  requestTimeoutMs: number;
}

interface SearchEnvironment {
  ELASTICSEARCH_URL: string;
  ELASTICSEARCH_API_KEY?: string | undefined;
  ELASTICSEARCH_REQUEST_TIMEOUT_MS: number;
}

/** Throws the ConfigError naming `key`; passed in by loadConfig. */
type Fail = (key: string, detail: string) => never;

export function readSearchConfig(env: SearchEnvironment, options: { isProduction: boolean; fail: Fail }): SearchConfig {
  const { fail } = options;
  const parsed = new URL(env.ELASTICSEARCH_URL);
  const basicAuth = parsed.username
    ? { username: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password) }
    : undefined;
  if (basicAuth && env.ELASTICSEARCH_API_KEY) {
    fail("ELASTICSEARCH_API_KEY", "and credentials in ELASTICSEARCH_URL are both set; use one of them");
  }
  // Credentials over plain HTTP would cross the network readable by anyone on the path.
  if (options.isProduction && parsed.protocol === "http:" && (basicAuth || env.ELASTICSEARCH_API_KEY)) {
    fail("ELASTICSEARCH_URL", "must use https in production when Elasticsearch credentials are set");
  }
  parsed.username = "";
  parsed.password = "";
  return {
    url: parsed.toString().replace(/\/+$/, ""),
    basicAuth,
    apiKey: env.ELASTICSEARCH_API_KEY,
    requestTimeoutMs: env.ELASTICSEARCH_REQUEST_TIMEOUT_MS,
  };
}
