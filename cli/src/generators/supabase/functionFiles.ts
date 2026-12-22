import { pascalCase } from "../names";

/**
 * The files `praxiflow add function <name> --auth <mode>` writes (patterns
 * 1.4): index.ts (transport: configuration, the verifier for the auth mode,
 * Deno.serve under import.meta.main), handler.ts (logic with injected
 * dependencies), handler_test.ts (Deno tests with no network), deno.json,
 * and the config.toml block. The text is what `deno fmt` writes, so a fresh
 * function passes `deno fmt --check` and `deno lint` as it is.
 */

export const AUTH_MODES = ["user", "webhook", "hook", "public", "operator"] as const;
export type AuthMode = (typeof AUTH_MODES)[number];

export interface FunctionNames {
  /** The folder, the URL segment and the config.toml block: orders_webhook. */
  name: string;
  /** PascalCase for identifiers: OrdersWebhook. */
  pascal: string;
  /** The secret's variable, for webhook and hook: ORDERS_WEBHOOK_SECRET / ORDERS_WEBHOOK_HOOK_SECRET. */
  secret?: string;
}

export function functionNames(name: string, mode: AuthMode): FunctionNames {
  const upper = name.toUpperCase();
  return {
    name,
    pascal: pascalCase(name),
    ...(mode === "webhook" ? { secret: `${upper}_SECRET` } : mode === "hook" ? { secret: `${upper}_HOOK_SECRET` } : {}),
  };
}

const MODE_SUMMARY: Readonly<Record<AuthMode, string>> = {
  user: "called by a signed-in user; the platform verifies the JWT (verify_jwt = true) and callerFromJwt resolves the caller",
  webhook: "called by a database webhook or a provider that sends a header; a shared secret, compared in constant time",
  hook: "called by a Supabase Auth hook; the Standard Webhooks signature of the raw body",
  public: "anonymous and public; no credentials, rate-limited per hashed client IP",
  operator: "operator-only (backfills, broadcasts); the bearer must be the service-role key, and it is a dry run unless the body says otherwise",
};

/** The config.toml block, with the reason for its verify_jwt next to it. */
export function renderConfigBlock(names: FunctionNames, mode: AuthMode): string {
  const reason: Readonly<Record<AuthMode, string[]>> = {
    user: ["# Called by signed-in users: the platform verifies their JWT before the function runs,", "# and callerFromJwt (_shared/auth.ts) resolves the caller with Supabase Auth."],
    webhook: [
      "# Called by a database webhook or a provider, which cannot send a user JWT. The",
      `# function checks the shared secret header first (verifyWebhookSecret, ${names.secret}).`,
    ],
    hook: [
      "# Called by a Supabase Auth hook, which signs its requests with Standard Webhooks.",
      `# The function verifies the signature of the raw body first (verifyStandardWebhook, ${names.secret}).`,
    ],
    public: [
      "# Anonymous and public: callers send no JWT. index.ts carries the @praxis:public reason,",
      `# and every request is rate-limited per hashed client IP (operational_policy.json: ${names.name}).`,
    ],
    operator: [
      "# Operator-only: the bearer must be the service-role key (verifyServiceRoleBearer),",
      "# which only the project's operators hold. A dry run unless the body sets dryRun to false.",
    ],
  };
  return [
    `[functions.${names.name}]`,
    ...reason[mode],
    `verify_jwt = ${mode === "user" ? "true" : "false"}`,
    `entrypoint = "./functions/${names.name}/index.ts"`,
    `import_map = "./functions/${names.name}/deno.json"`,
    "",
  ].join("\n");
}

export function renderDenoJson(): string {
  return `${JSON.stringify({ imports: { "@std/assert": "jsr:@std/assert@1.0.19", "@supabase/supabase-js": "npm:@supabase/supabase-js@2.120.1" } }, null, 2)}\n`;
}

/** The .env.example entry for the function's secret. */
export function renderEnvEntry(names: FunctionNames, mode: AuthMode): string {
  if (mode === "webhook") {
    return [
      "",
      `# Shared secret that callers of the ${names.name} function send in the`,
      "# x-webhook-secret header (a database webhook's HTTP headers, or the provider's",
      "# settings). At least 32 characters; different per environment.",
      "# Mint: openssl rand -hex 32",
      `${names.secret}=`,
      "",
    ].join("\n");
  }
  return [
    "",
    `# The Standard Webhooks secret of the Auth hook that calls ${names.name}, as the`,
    "# dashboard shows it (v1,whsec_...). Set in Authentication -> Hooks; locally in",
    "# config.toml's [auth.hook.*] block. Different per environment.",
    `${names.secret}=`,
    "",
  ].join("\n");
}

function indexImports(names: FunctionNames, mode: AuthMode): string[] {
  const config = {
    user: ["ConfigError", "denoEnv", "type EnvSource", "loadPlatformConfig", "operationalPolicy"],
    webhook: ["ConfigError", "denoEnv", "type EnvSource", "operationalPolicy", "requireEnv"],
    hook: ["ConfigError", "denoEnv", "type EnvSource", "operationalPolicy", "requireEnv"],
    public: ["ConfigError", "denoEnv", "type EnvSource", "loadPlatformConfig", "operationalPolicy", "rateLimitPolicy", "requireEnv"],
    operator: ["ConfigError", "denoEnv", "type EnvSource", "loadPlatformConfig", "operationalPolicy"],
  }[mode];
  const lines: string[] = [];
  if (mode === "user") lines.push('import { type AuthClient, callerFromJwt } from "../_shared/auth.ts";', 'import { userClient } from "../_shared/clients.ts";');
  if (mode === "webhook") lines.push('import { verifyWebhookSecret } from "../_shared/auth.ts";');
  if (mode === "hook") lines.push('import { verifyStandardWebhook } from "../_shared/auth.ts";');
  if (mode === "public") lines.push('import { serviceClient } from "../_shared/clients.ts";');
  if (mode === "operator") lines.push('import { verifyServiceRoleBearer } from "../_shared/auth.ts";');
  lines.push(importLine(config, "../_shared/config.ts"));
  lines.push('import { errorResponse, HttpError } from "../_shared/http.ts";');
  lines.push('import { createLogger, type LogSink, requestIdFrom } from "../_shared/observability.ts";');
  if (mode === "public") {
    lines.push(importLine(["clientIp", "databaseRateLimiter", "enforceRateLimit", "type RateLimiter", "type RpcCall"], "../_shared/rate_limit.ts"));
  }
  lines.push(importLine([`handle${names.pascal}`, `type ${names.pascal}Deps`], "./handler.ts"));
  return lines;
}

/** An import statement as deno fmt writes it: one line up to 120 characters, else one name per line. */
function importLine(unsorted: string[], from: string): string {
  const key = (name: string) => name.replace(/^type /, "").toLowerCase();
  const names = [...unsorted].sort((left, right) => (key(left) < key(right) ? -1 : key(left) > key(right) ? 1 : 0));
  const single = `import { ${names.join(", ")} } from "${from}";`;
  if (single.length <= 120) return single;
  return [`import {`, ...names.map((name) => `  ${name},`), `} from "${from}";`].join("\n");
}

function loadBody(names: FunctionNames, mode: AuthMode): string[] {
  const body = "      maxBodyBytes: operationalPolicy.requestBody.maxBytes,";
  switch (mode) {
    case "user":
      return [
        "    const platform = loadPlatformConfig(env);",
        "    shared = {",
        "      authenticate: async (request) => {",
        "        const client = options.authClient ?? userClient(request, platform);",
        "        const caller = await callerFromJwt(request, client);",
        "        return { id: caller.id };",
        "      },",
        body,
        "    };",
      ];
    case "webhook":
      return [
        `    const secret = requireEnv(env, "${names.secret}", { minLength: 32 });`,
        "    shared = {",
        "      authenticate: async (request) => {",
        "        await verifyWebhookSecret(request, secret);",
        "        return null;",
        "      },",
        body,
        "    };",
      ];
    case "hook":
      return [
        `    const secret = requireEnv(env, "${names.secret}");`,
        "    shared = {",
        "      authenticate: async (request, payload) => {",
        "        await verifyStandardWebhook(request, payload, secret);",
        "        return null;",
        "      },",
        body,
        "    };",
      ];
    case "public":
      return [
        '    const rateLimitSecret = requireEnv(env, "RATE_LIMIT_HASH_SECRET", { minLength: 32 });',
        "    let limiter = options.rateLimiter;",
        "    if (!limiter) {",
        "      const client = serviceClient(loadPlatformConfig(env));",
        "      const rpc: RpcCall = (fn, args) => client.rpc(fn, args);",
        "      limiter = databaseRateLimiter(rpc);",
        "    }",
        `    const policy = rateLimitPolicy("${names.name}");`,
        "    const rateLimiter = limiter;",
        "    shared = {",
        "      authenticate: async (request) => {",
        "        await enforceRateLimit({",
        "          limiter: rateLimiter,",
        "          secret: rateLimitSecret,",
        `          policyKey: "${names.name}",`,
        "          policy,",
        "          parts: [clientIp(request)],",
        "        });",
        "        return null;",
        "      },",
        body,
        "    };",
      ];
    case "operator":
      return [
        "    const platform = loadPlatformConfig(env);",
        "    shared = {",
        "      authenticate: async (request) => {",
        "        await verifyServiceRoleBearer(request, platform.serviceRoleKey);",
        "        return null;",
        "      },",
        body,
        "    };",
      ];
  }
}

export function renderIndex(names: FunctionNames, mode: AuthMode): string {
  const header = mode === "public"
    ? [`// @praxis:public ${names.name} answers anonymous callers; it is rate-limited per hashed client IP and changes state only through one restricted RPC.`]
    : [`// Auth: ${MODE_SUMMARY[mode]}.`];
  const serverOptions = [
    "export interface ServerOptions {",
    "  sink?: LogSink;",
    ...(mode === "user" ? ["  /** Replaces the Supabase Auth client that resolves the caller (tests). */", "  authClient?: AuthClient;"] : []),
    ...(mode === "public" ? ["  /** Replaces the database rate limiter (tests). */", "  rateLimiter?: RateLimiter;"] : []),
    "}",
  ];
  return [
    ...header,
    "//",
    "// Transport only: reads configuration, wires dependencies and hands the",
    "// request to handler.ts. Deno.serve runs only when this file is the entry",
    "// point, so tests import createServer without starting a server.",
    "",
    ...indexImports(names, mode),
    "",
    `export const FUNCTION_NAME = "${names.name}";`,
    "",
    ...serverOptions,
    "",
    `type SharedDeps = Omit<${names.pascal}Deps, "logger">;`,
    "",
    "export function createServer(env: EnvSource, options: ServerOptions = {}): (request: Request) => Promise<Response> {",
    "  let shared: SharedDeps | undefined;",
    "  const load = (): SharedDeps => {",
    "    if (shared) return shared;",
    ...loadBody(names, mode),
    "    return shared;",
    "  };",
    "",
    "  return (request) => {",
    "    const logger = createLogger({ fn: FUNCTION_NAME, requestId: requestIdFrom(request), sink: options.sink });",
    "    let deps: SharedDeps;",
    "    try {",
    "      deps = load();",
    "    } catch (error) {",
    '      logger.error("config_invalid", { key: error instanceof ConfigError ? error.key : "unknown" });',
    "      return Promise.resolve(",
    '        errorResponse(new HttpError(500, "misconfigured", "The function is not configured."), logger.requestId),',
    "      );",
    "    }",
    `    return handle${names.pascal}(request, { ...deps, logger });`,
    "  };",
    "}",
    "",
    "if (import.meta.main) {",
    "  Deno.serve(createServer(denoEnv()));",
    "}",
    "",
  ].join("\n");
}

export function renderHandler(names: FunctionNames, mode: AuthMode): string {
  const p = names.pascal;
  const operator = mode === "operator";
  const input = operator
    ? [
      "/** The request body: operator work is a dry run unless dryRun is false. */",
      `export interface ${p}Input {`,
      "  dryRun: boolean;",
      "}",
      "",
      "/** Checks the body's shape and returns it typed, or throws 422 with field details. */",
      `export function parse${p}Input(input: unknown): ${p}Input {`,
      "  if (typeof input !== \"object\" || input === null || Array.isArray(input)) {",
      '    throw new HttpError(422, "validation_failed", "The body must be a JSON object.", { body: ["Expected an object."] });',
      "  }",
      "  const dryRun = (input as Record<string, unknown>).dryRun ?? true;",
      '  if (typeof dryRun !== "boolean") {',
      '    throw new HttpError(422, "validation_failed", "The body is invalid.", { dryRun: ["Expected true or false."] });',
      "  }",
      "  return { dryRun };",
      "}",
    ]
    : [
      "/** The request body this function accepts. */",
      `export interface ${p}Input {`,
      "  message: string;",
      "}",
      "",
      "/** Checks the body's shape and returns it typed, or throws 422 with field details. */",
      `export function parse${p}Input(input: unknown): ${p}Input {`,
      "  if (typeof input !== \"object\" || input === null || Array.isArray(input)) {",
      '    throw new HttpError(422, "validation_failed", "The body must be a JSON object.", { body: ["Expected an object."] });',
      "  }",
      "  const message = (input as Record<string, unknown>).message;",
      '  if (typeof message !== "string" || message.trim() === "" || message.length > 1000) {',
      '    throw new HttpError(422, "validation_failed", "The body is invalid.", {',
      '      message: ["Expected 1 to 1000 characters."],',
      "    });",
      "  }",
      "  return { message };",
      "}",
    ];
  const work = operator
    ? [
      "    // Replace with the work. Count what would change first; change it only when dryRun is false.",
      `    logger.info("${names.name}_handled", { status: 200, dryRun: input.dryRun });`,
      "    return json({ dryRun: input.dryRun, processed: 0 }, 200, headers);",
    ]
    : [
      "    // Replace with the work: one narrow RPC or provider call. The database (RLS) stays the authority.",
      `    logger.info("${names.name}_handled", { status: 200, signedIn: caller !== null });`,
      "    return json({ ok: true, length: input.message.length }, 200, headers);",
    ];
  return [
    `// ${names.name}: ${MODE_SUMMARY[mode]}.`,
    "// Logic only: dependencies arrive as arguments; nothing here reads the",
    "// environment or starts a server.",
    "",
    'import { assertMethod, errorResponse, HttpError, json, parseJsonText, readTextBody } from "../_shared/http.ts";',
    'import type { Logger } from "../_shared/observability.ts";',
    "",
    `export interface ${p}Deps {`,
    "  /**",
    "   * Authenticates the caller before any work; index.ts wires the check for",
    `   * this function's auth mode (${mode}). It receives the raw body, which a`,
    "   * signature covers, and returns the signed-in caller, or null.",
    "   */",
    "  authenticate: (request: Request, body: string) => Promise<{ id: string } | null>;",
    "  maxBodyBytes: number;",
    "  logger: Logger;",
    "}",
    "",
    ...input,
    "",
    `export async function handle${p}(request: Request, deps: ${p}Deps): Promise<Response> {`,
    "  const { logger } = deps;",
    '  const headers = new Headers({ "x-request-id": logger.requestId });',
    "  try {",
    '    assertMethod(request, ["POST"]);',
    "    const body = await readTextBody(request, deps.maxBodyBytes);",
    `    ${operator ? "await" : "const caller = await"} deps.authenticate(request, body);`,
    `    const input = parse${p}Input(parseJsonText(body));`,
    ...work,
    "  } catch (error) {",
    "    const status = error instanceof HttpError ? error.status : 500;",
    '    logger.log(status >= 500 ? "error" : "warn", "request_failed", {',
    "      status,",
    '      code: error instanceof HttpError ? error.code : "internal_error",',
    "      ...(status >= 500 ? { error } : {}),",
    "    });",
    "    return errorResponse(error, logger.requestId, headers);",
    "  }",
    "}",
    "",
  ].join("\n");
}

/** A body the function accepts, as a JavaScript literal in the tests. */
function validBody(mode: AuthMode): string {
  return mode === "operator" ? "{ dryRun: true }" : '{ message: "hello" }';
}

function invalidBody(mode: AuthMode): { body: string; field: string } {
  return mode === "operator" ? { body: '{ dryRun: "yes" }', field: "dryRun" } : { body: '{ message: "" }', field: "message" };
}

/** The configured-server test: the real verifier with no network. */
function serverTest(names: FunctionNames, mode: AuthMode): string[] {
  switch (mode) {
    case "user":
      return [
        'Deno.test("a configured server resolves the caller with Supabase Auth", async () => {',
        "  const authClient = {",
        "    auth: {",
        "      getUser: (jwt?: string) =>",
        "        Promise.resolve(",
        '          jwt === "user-token"',
        '            ? { data: { user: { id: "user-1" } }, error: null }',
        '            : { data: { user: null }, error: new Error("invalid JWT") },',
        "        ),",
        "    },",
        "  };",
        "  const serve = createServer(new Map(PLATFORM), { sink: () => {}, authClient });",
        '  const refused = await serve(post(BODY, { authorization: "Bearer forged" }));',
        "  assertEquals(refused.status, 401);",
        "  await refused.body?.cancel();",
        '  const accepted = await serve(post(BODY, { authorization: "Bearer user-token" }));',
        "  assertEquals(accepted.status, 200);",
        "  await accepted.body?.cancel();",
        "});",
      ];
    case "webhook":
      return [
        'Deno.test("a configured server verifies the shared secret", async () => {',
        `  const serve = createServer(new Map([["${names.secret}", SECRET]]), { sink: () => {} });`,
        '  const refused = await serve(post(BODY, { "x-webhook-secret": "w".repeat(36) }));',
        "  assertEquals(refused.status, 401);",
        "  await refused.body?.cancel();",
        '  const accepted = await serve(post(BODY, { "x-webhook-secret": SECRET }));',
        "  assertEquals(accepted.status, 200);",
        "  await accepted.body?.cancel();",
        "});",
      ];
    case "hook":
      return [
        "/** Signs a body the way Supabase Auth hooks do (Standard Webhooks). */",
        "async function signed(body: string, secret = HOOK_SECRET): Promise<Record<string, string>> {",
        '  const id = "msg_test";',
        "  const timestamp = String(Math.floor(Date.now() / 1000));",
        "  const key = await crypto.subtle.importKey(",
        '    "raw",',
        '    Uint8Array.from(atob(secret.replace(/^v1,whsec_/, "")), (char) => char.charCodeAt(0)),',
        '    { name: "HMAC", hash: "SHA-256" },',
        "    false,",
        '    ["sign"],',
        "  );",
        '  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`));',
        "  const encoded = btoa(String.fromCharCode(...new Uint8Array(signature)));",
        '  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": `v1,${encoded}` };',
        "}",
        "",
        'Deno.test("a configured server verifies the Standard Webhooks signature", async () => {',
        `  const serve = createServer(new Map([["${names.secret}", HOOK_SECRET]]), { sink: () => {} });`,
        "  const text = JSON.stringify(BODY);",
        '  const forged = await serve(post(BODY, await signed(text, "v1,whsec_" + btoa("another-secret-0123456789"))));',
        "  assertEquals(forged.status, 401);",
        "  await forged.body?.cancel();",
        "  const accepted = await serve(post(BODY, await signed(text)));",
        "  assertEquals(accepted.status, 200);",
        "  await accepted.body?.cancel();",
        "});",
      ];
    case "public":
      return [
        'Deno.test("a configured server rate-limits per client IP", async () => {',
        "  let calls = 0;",
        "  const rateLimiter = () => {",
        "    calls += 1;",
        "    return Promise.resolve({ allowed: calls <= 1, remaining: 0, retryAfter: 30 });",
        "  };",
        '  const serve = createServer(new Map([...PLATFORM, ["RATE_LIMIT_HASH_SECRET", SECRET]]), {',
        "    sink: () => {},",
        "    rateLimiter,",
        "  });",
        "  const first = await serve(post(BODY));",
        "  assertEquals(first.status, 200);",
        "  await first.body?.cancel();",
        "  const second = await serve(post(BODY));",
        "  assertEquals(second.status, 429);",
        '  assertEquals(second.headers.get("retry-after"), "30");',
        "  await second.body?.cancel();",
        "});",
      ];
    case "operator":
      return [
        'Deno.test("a configured server accepts only the service-role key", async () => {',
        "  const serve = createServer(new Map(PLATFORM), { sink: () => {} });",
        '  const refused = await serve(post(BODY, { authorization: "Bearer anon-key" }));',
        "  assertEquals(refused.status, 401);",
        "  await refused.body?.cancel();",
        "  const accepted = await serve(post(BODY, { authorization: `Bearer ${SERVICE_KEY}` }));",
        "  assertEquals(accepted.status, 200);",
        "  assertEquals(await accepted.json(), { dryRun: true, processed: 0 });",
        "});",
      ];
  }
}

/** The first variable createServer requires for each mode: the one the misconfigured log names. */
function firstRequired(names: FunctionNames, mode: AuthMode): string {
  if (mode === "webhook" || mode === "hook") return names.secret!;
  if (mode === "public") return "RATE_LIMIT_HASH_SECRET";
  return "SUPABASE_URL";
}

export function renderHandlerTest(names: FunctionNames, mode: AuthMode): string {
  const p = names.pascal;
  const invalid = invalidBody(mode);
  const constants = [
    'const SECRET = "test-shared-secret-0123456789abcdef";',
    ...(mode === "hook" ? ['const HOOK_SECRET = "v1,whsec_" + btoa("test-hook-secret-0123456789abcdef");'] : []),
    ...(mode === "user" || mode === "public" || mode === "operator"
      ? [
        'const SERVICE_KEY = "test-service-role-key-0123456789";',
        "const PLATFORM: Array<[string, string]> = [",
        '  ["SUPABASE_URL", "http://127.0.0.1:1"],',
        '  ["SUPABASE_ANON_KEY", "anon-key"],',
        '  ["SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY],',
        "];",
      ]
      : []),
    `const URL_ = "http://localhost/functions/v1/${names.name}";`,
    `const BODY = ${validBody(mode)};`,
  ];
  const usesSecret = mode === "webhook" || mode === "public";
  return [
    'import { assert, assertEquals } from "@std/assert";',
    'import { HttpError } from "../_shared/http.ts";',
    'import { createLogger } from "../_shared/observability.ts";',
    importLine([`handle${p}`, `type ${p}Deps`], "./handler.ts"),
    'import { createServer } from "./index.ts";',
    "",
    ...constants.filter((line) => usesSecret || !line.startsWith("const SECRET")),
    "",
    `function setup(overrides: Partial<${p}Deps> = {}) {`,
    "  const lines: string[] = [];",
    "  const authenticated: string[] = [];",
    `  const deps: ${p}Deps = {`,
    "    authenticate: (_request, body) => {",
    "      authenticated.push(body);",
    "      return Promise.resolve(null);",
    "    },",
    "    maxBodyBytes: 1024,",
    `    logger: createLogger({ fn: "${names.name}", requestId: "req-test-0001", sink: (line) => lines.push(line) }),`,
    "    ...overrides,",
    "  };",
    "  return { deps, lines, authenticated };",
    "}",
    "",
    "function post(body: unknown, headers: Record<string, string> = {}): Request {",
    "  return new Request(URL_, {",
    '    method: "POST",',
    '    headers: { "content-type": "application/json", ...headers },',
    '    body: typeof body === "string" ? body : JSON.stringify(body),',
    "  });",
    "}",
    "",
    'Deno.test("only POST is accepted", async () => {',
    "  const { deps } = setup();",
    `  const response = await handle${p}(new Request(URL_), deps);`,
    "  assertEquals(response.status, 405);",
    '  assertEquals((await response.json()).error.code, "method_not_allowed");',
    "});",
    "",
    'Deno.test("an unauthenticated caller is refused before any work", async () => {',
    "  const { deps } = setup({",
    '    authenticate: () => Promise.reject(new HttpError(401, "unauthorized", "Missing or invalid credentials.")),',
    "  });",
    `  const response = await handle${p}(post(BODY), deps);`,
    "  assertEquals(response.status, 401);",
    "  const body = await response.json();",
    '  assertEquals(body.error.code, "unauthorized");',
    '  assertEquals(body.error.requestId, "req-test-0001");',
    "});",
    "",
    'Deno.test("the body is checked before the caller is trusted with it", async () => {',
    "  const { deps, authenticated } = setup();",
    `  const invalid = await handle${p}(post(${invalid.body}), deps);`,
    "  assertEquals(invalid.status, 422);",
    `  assertEquals(Object.keys((await invalid.json()).error.details), ["${invalid.field}"]);`,
    "",
    `  const notJson = await handle${p}(post("{not json"), deps);`,
    "  assertEquals(notJson.status, 400);",
    "  await notJson.body?.cancel();",
    "",
    `  const wrongType = await handle${p}(post(BODY, { "content-type": "text/plain" }), deps);`,
    "  assertEquals(wrongType.status, 415);",
    "  await wrongType.body?.cancel();",
    "",
    `  const tooLarge = await handle${p}(post({ ...BODY, padding: "x".repeat(2048) }), deps);`,
    "  assertEquals(tooLarge.status, 413);",
    "  await tooLarge.body?.cancel();",
    "  assertEquals(authenticated.length, 2, \"only the bodies of the right type and size reach the verifier\");",
    "});",
    "",
    'Deno.test("a valid request succeeds", async () => {',
    "  const { deps, lines } = setup();",
    `  const response = await handle${p}(post(BODY), deps);`,
    "  assertEquals(response.status, 200);",
    `  assertEquals(await response.json(), ${mode === "operator" ? "{ dryRun: true, processed: 0 }" : "{ ok: true, length: 5 }"});`,
    '  assertEquals(response.headers.get("x-request-id"), "req-test-0001");',
    `  assert(lines.some((line) => JSON.parse(line).event === "${names.name}_handled"));`,
    "});",
    "",
    'Deno.test("an unexpected failure answers 500 without internals", async () => {',
    '  const { deps, lines } = setup({ authenticate: () => Promise.reject(new Error("exploded at /internal/path")) });',
    `  const response = await handle${p}(post(BODY), deps);`,
    "  assertEquals(response.status, 500);",
    "  const text = await response.text();",
    '  assert(!text.includes("/internal/path"), "no internal detail in the response");',
    '  assertEquals(JSON.parse(text).error.code, "internal_error");',
    '  assert(lines.some((line) => JSON.parse(line).level === "error"));',
    "});",
    "",
    'Deno.test("missing configuration answers 500 and names the key in the log", async () => {',
    "  const lines: string[] = [];",
    "  const serve = createServer(new Map<string, string>(), { sink: (line) => lines.push(line) });",
    "  const response = await serve(post(BODY));",
    "  assertEquals(response.status, 500);",
    '  assertEquals((await response.json()).error.code, "misconfigured");',
    `  assertEquals(JSON.parse(lines[0]).key, "${firstRequired(names, mode)}");`,
    "});",
    "",
    ...serverTest(names, mode),
    "",
  ].join("\n");
}
