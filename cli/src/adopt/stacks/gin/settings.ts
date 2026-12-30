import { GoFunction, GoProject, isGroup, isName, isOp, listed, Node, plain, statements } from "./source";

/*
 * What the application tells its HTTP server, Gin's engine and its database
 * pool: timeouts, how paths and proxies are treated, how many connections
 * there are and how long a statement may take. No behaviour test sees these,
 * and Praxis's own values would end a long answer or a long query that has no
 * limit today, so they are read from the code and compared.
 */

export interface ServerSettings {
  /** Fields of the http.Server that listens: { "ReadHeaderTimeout": "10 * time.Second" }. */
  server: Record<string, string>;
  /** Settings of gin.Engine that are not Gin's default: { "RedirectTrailingSlash": "false" }. */
  engine: Record<string, string>;
  /** What SetTrustedProxies is given; null when it is not called, and Gin then trusts every proxy. */
  trustedProxies: string | null;
  /** What the code sets on pgxpool's configuration: { "MaxConns": "10", "RuntimeParams[statement_timeout]": "\"5000\"" }. */
  pool: Record<string, string>;
}

const SERVER_FIELDS = new Set(["ReadTimeout", "ReadHeaderTimeout", "WriteTimeout", "IdleTimeout", "MaxHeaderBytes"]);
/** gin.New() and gin.Default(). */
export const ENGINE_DEFAULTS: Readonly<Record<string, string>> = {
  RedirectTrailingSlash: "true", RedirectFixedPath: "false", HandleMethodNotAllowed: "false", ForwardedByClientIP: "true", UseRawPath: "false", UnescapePathValues: "true", RemoveExtraSlash: "false", ContextWithFallback: "false", MaxMultipartMemory: "32 << 20",
};

/** Fields of pgxpool.Config and its ConnConfig that decide how the database is used. */
const POOL_FIELDS = new Set(["MaxConns", "MinConns", "MinIdleConns", "MaxConnLifetime", "MaxConnLifetimeJitter", "MaxConnIdleTime", "HealthCheckPeriod", "ConnectTimeout", "DefaultQueryExecMode", "StatementCacheCapacity", "DescriptionCacheCapacity", "RuntimeParams", "Tracer"]);
const POOL_HOOKS = new Set(["BeforeConnect", "AfterConnect", "BeforeAcquire", "PrepareConn", "AfterRelease", "BeforeClose"]);
/** Praxis's variables for the pool (internal/config), with the field each one sets. Unset, one counts with the default the code gives it. */
const POOL_VARIABLES: Readonly<Record<string, string>> = { DATABASE_POOL_MAX: "MaxConns", DATABASE_CONNECT_TIMEOUT_MS: "ConnectTimeout", DATABASE_STATEMENT_TIMEOUT_MS: "RuntimeParams[statement_timeout]" };

interface FoundServer {
  fields: Record<string, string>;
  file: string;
  /** What is around it: the function, the variable and the address. A listener for metrics says so there. */
  around: string;
}
const NOT_THE_API = /metric|prometheus|pprof|debug|admin|internal|probe/i;

/** `only` are the folders the application is built from. */
export function readSettings(project: GoProject, only: ReadonlySet<string>): ServerSettings {
  const settings: ServerSettings = { server: {}, engine: {}, trustedProxies: null, pool: {} };
  const servers: FoundServer[] = [];
  const defaults = new Map<string, string>();
  for (const file of project.files.filter((item) => only.has(item.folder))) {
    const net = [...file.imports].find(([, target]) => target === "net/http")?.[0];
    const targets = [...file.imports.values()];
    const gin = targets.includes("github.com/gin-gonic/gin");
    const pgx = targets.some((target) => target.startsWith("github.com/jackc/pgx/v5"));
    /** `when` is the condition of the if this is in. */
    const look = (code: GoFunction, items: readonly Node[], variables: Map<string, FoundServer>, when = ""): void => {
      for (const statement of statements(items)) {
        const equals = statement.findIndex((item) => isOp(item, "="));
        const name = statement[equals - 1];
        const value = statement.slice(equals + 1);
        const isField = equals > 2 && isName(name) && isOp(statement[equals - 2], ".");
        if (gin && isField && name.value in ENGINE_DEFAULTS) {
          const text = plain(value);
          if (text !== ENGINE_DEFAULTS[name.value]) settings.engine[name.value] = text;
          else delete settings.engine[name.value];
        }
        // server.WriteTimeout = time.Minute, after the literal.
        if (isField && SERVER_FIELDS.has(name.value) && isName(statement[equals - 3]) && variables.has(statement[equals - 3].value)) variables.get(statement[equals - 3].value)!.fields[name.value] = plain(value);
        if (pgx) pool(statement, equals, name, value, isField, when);
        const target = statement.findIndex((item) => isOp(item, ":=") || isOp(item, "="));
        const variable = target > 0 && isName(statement[target - 1]) ? statement[target - 1].value : "";
        const condition = isName(statement[0], "if") ? plain(statement.slice(1, statement.findIndex((item) => isGroup(item, "{")))) : when;
        statement.forEach((item, index) => {
          if (gin && isName(item, "SetTrustedProxies") && isGroup(statement[index + 1], "(")) settings.trustedProxies = plain(listed(statement[index + 1].items)[0] ?? []);
          if (net && isGroup(item, "{") && isName(statement[index - 1], "Server") && isOp(statement[index - 2], ".") && isName(statement[index - 3], net)) {
            const fields = listed(item.items).filter((part) => isName(part[0]) && isOp(part[1], ":"));
            if (fields.some((part) => part[0].value === "Handler")) {
              const address = fields.find((part) => part[0].value === "Addr");
              const found = { fields: Object.fromEntries(fields.filter((part) => SERVER_FIELDS.has(part[0].value)).map((part) => [part[0].value, plain(part.slice(2))])), file: file.file, around: `${code.name} ${variable} ${address ? plain(address.slice(2)) : ""}` };
              servers.push(found);
              if (variable) variables.set(variable, found);
            }
          }
          if (isGroup(item, "(") && isName(statement[index - 1])) variableDefault(item);
          if (isGroup(item)) look(code, item.items, variables, condition);
        });
      }
    };
    for (const code of file.functions) look(code, code.body, new Map());
  }

  function pool(statement: Node[], equals: number, name: Node, value: Node[], isField: boolean, when: string): void {
    const text = plain(value);
    // if cfg.PoolMax > 0 { config.MaxConns = cfg.PoolMax }: nothing is set until somebody gives the value.
    const given = /^(\S+) (?:> 0|>= 1|!= 0)$/.exec(when)?.[1];
    if (given && text.includes(given)) return;
    if (isField && POOL_FIELDS.has(name.value) && !(name.value === "RuntimeParams" && isMade(value))) settings.pool[name.value] = text;
    else if (isField && POOL_HOOKS.has(name.value)) settings.pool[name.value] = "a function";
    else if (equals > 2 && isGroup(name, "[") && isName(statement[equals - 2], "RuntimeParams")) settings.pool[`RuntimeParams[${name.items[0]?.value ?? ""}]`] = text;
  }

  /** milliseconds("DATABASE_CONNECT_TIMEOUT_MS", 5_000, 1): what counts when the variable is not set. */
  function variableDefault(list: Node): void {
    const [variable, value] = listed(list.items);
    if (variable?.length === 1 && variable[0].kind === "text" && variable[0].value in POOL_VARIABLES && value?.length === 1 && value[0].kind === "number" && Number(value[0].value) !== 0) defaults.set(variable[0].value, value[0].value);
  }

  // Praxis's own place for it, else the first one that is not for metrics or the like.
  const server = servers.find((item) => item.file === "internal/http/server.go" && !NOT_THE_API.test(item.around)) ?? servers.find((item) => !NOT_THE_API.test(item.around)) ?? servers[0];
  settings.server = server?.fields ?? {};
  for (const [variable, value] of defaults) settings.pool[POOL_VARIABLES[variable]] ??= variable.endsWith("_MS") ? `${value} ms (${variable} when it is not set)` : value;
  return settings;
}

/** map[string]string{} and make(map[string]string): a map with nothing in it. */
const isMade = (value: readonly Node[]): boolean => isName(value[0], "make") || (isName(value[0], "map") && isGroup(value[value.length - 1], "{") && value[value.length - 1].items.length === 0);

/** An expression that means the same in another file: numbers, texts and time.Second. */
export const isConstant = (expression: string): boolean => /^(?:[\d_.]+|"[^"]*"|time\.\w+|nil|true|false|\[\]string|[\s(){},*+<]|<<)+$/.test(expression);

const named = (value: string | undefined) => (value === undefined ? "not set" : value);

/** What differs between two, as sentences. An expression that reads the configuration is taken as it is. */
export function changedSettings(before: ServerSettings, now: ServerSettings): Array<{ setting: string; before: string; now: string }> {
  const changes: Array<{ setting: string; before: string; now: string }> = [];
  const compare = (kind: string, left: Record<string, string>, right: Record<string, string>, fallback: Readonly<Record<string, string>> = {}) => {
    for (const name of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
      const [was, is] = [left[name] ?? fallback[name], right[name] ?? fallback[name]];
      if (was === is) continue;
      // A value that moved into the configuration cannot be compared; one that came or went can.
      if (was !== undefined && is !== undefined && !(isConstant(was) && isConstant(is))) continue;
      changes.push({ setting: `${kind}${name}`, before: named(was), now: named(is) });
    }
  };
  compare("http.Server.", before.server, now.server);
  compare("engine.", before.engine, now.engine, ENGINE_DEFAULTS);
  compare("pgxpool.Config.", before.pool, now.pool);
  const [was, is] = [before.trustedProxies, now.trustedProxies];
  if (was !== is && (was === null || is === null || (isConstant(was) && isConstant(is)))) changes.push({ setting: "engine.SetTrustedProxies", before: was ?? "not called", now: is ?? "not called" });
  return changes;
}

/** Parts of Praxis's baseline that change what a request gets, by their field of httpx.Without. */
const PROTECTIONS = ["SecurityHeaders", "CORS", "RateLimits", "BodyLimit", "RequestIDHeader"];

/**
 * What of Praxis's baseline cmd/api turns on. The reference leaves out all of
 * it, because the old code had none of it or its own. Nothing to say when the
 * project's httpx is not laid out as the reference's.
 */
export function baselineAdded(project: GoProject): string[] {
  if (!project.package("internal/http").some((file) => file.types.some((type) => type.name === "Without"))) return [];
  const added: string[] = [];
  for (const file of project.package("cmd/api")) {
    const alias = [...file.imports].find(([, target]) => project.folderOf(target) === "internal/http")?.[0];
    const look = (items: readonly Node[]): void => items.forEach((item, index) => {
      if (isGroup(item, "{") && isName(items[index - 1], "Options") && isName(items[index - 3]) && items[index - 3].value === alias) {
        const fields = new Map(listed(item.items).filter((part) => isOp(part[1], ":")).map((part) => [part[0].value, part.slice(2)]));
        if (fields.has("Idempotency") && plain(fields.get("Idempotency")!) !== "nil") added.push("Idempotency");
        const without = new Map(listed(fields.get("Without")?.find((part) => isGroup(part, "{"))?.items ?? []).map((part) => [part[0].value, plain(part.slice(2))]));
        // A variable for it was built elsewhere; only what is written here can be read.
        if (!fields.has("Without") || without.size) added.push(...PROTECTIONS.filter((name) => without.get(name) !== "true"));
      }
      if (isGroup(item)) look(item.items);
    });
    for (const code of file.functions) look(code.body);
  }
  return [...new Set(added)];
}
