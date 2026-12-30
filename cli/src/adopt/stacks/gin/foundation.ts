import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PraxisConfig } from "../../../config/schema";
import { generatorClock } from "../../../generators/prisma";
import { GoShape, goTree, MIGRATION_TOOLS, migrationVersionOf } from "../../../lifecycle/goProject";
import type { Tree, TreeFile } from "../../../lifecycle/tree";
import { composeServed, planFiles, postgresImageOf } from "../../foundation";
import type { FoundationPlan } from "../../stack";
import type { GinDetected } from "./detect";
import { ENGINE_DEFAULTS, isConstant, ServerSettings } from "./settings";
import { readGo, requirements } from "./source";
import type { GinState } from "./state";

/*
 * What stage 2 adds to a Gin backend: the config, platform and http packages,
 * the OpenAPI file and one migration, which nothing runs yet. Every import has
 * the project's module path, and the migrator is the project's own tool.
 */

export interface GinPlan extends FoundationPlan {
  /** The PostgreSQL image Praxis projects run. */
  postgresImage: string;
}

const STAGE_TWO = /^internal\/(?:config|platform|http)\/.+\.go$/;
const MIGRATION = /^db\/migrations\/(.+)$/;
const OPENAPI = "openapi/openapi.yaml";

/** The template as this project has it: its module path, its tool, and its settings where Praxis's differ. */
export function ownTree(tree: Tree, state: Pick<GinState, "config" | "module" | "migrationTool" | "settings" | "app" | "environment" | "databaseVariable">, migrations: readonly string[]): Tree {
  const go: GoShape = { template: `example.com/${String(state.config.name)}`, module: state.module, tool: state.migrationTool, migrations };
  return withConfiguration(withSettings(goTree(tree, go, generatorClock()), state.settings), state);
}

export async function planFoundation(root: string, config: PraxisConfig, detected: Pick<GinDetected, "migrations" | "migrationFolder">, state: GinState, templatesRoot?: string): Promise<GinPlan> {
  const tree = ownTree(await composeServed(config, state, undefined, templatesRoot), state, detected.migrations);
  const files = goFiles(tree);
  const waits = new Map<string, string>();
  const plan = planFiles(root, tree, (file) => {
    const migration = MIGRATION.exec(file);
    // Beside the project's own, where its tool reads them; stage 3 moves the folder.
    if (migration) return `${detected.migrationFolder}/${migration[1]}`;
    if (file === OPENAPI) return true;
    if (!STAGE_TWO.test(file) || isTestCode(file)) return file === "go.mod" ? null : false;
    // In Go the files of a folder are one package: a second one beside the project's own could declare a name twice.
    const own = goFilesIn(root, path.posix.dirname(file));
    if (own.length > 0) waits.set(file, `the project has a package of its own in ${path.posix.dirname(file)}; the two are merged then`);
    return own.length === 0;
  }, (file) => (file.endsWith(".go") ? packagesOf(files, file, state.module) : []));
  const later = plan.later.map((item) => (waits.has(item.path) ? { ...item, reason: waits.get(item.path)! } : item));
  const modules = new Set([...plan.files.keys()].filter((file) => file.endsWith(".go")).flatMap((file) => files.get(file) ?? []));
  return { tree, files: plan.files, later, ...withModules(root, tree, modules), postgresImage: postgresImageOf(tree) };
}

/** Tests, and what only they use: they come with the test tools, in stage 3. */
const isTestCode = (file: string) => file.endsWith("_test.go") || file.startsWith("internal/platform/database/databasetest/");

const goFiles = (tree: Tree): Map<string, string[]> =>
  new Map([...tree].filter(([file]) => file.endsWith(".go") && !isTestCode(file)).map(([file, { contents }]) => [file, [...readGo(file, contents.toString("utf8")).imports.values()]]));

function goFilesIn(root: string, folder: string): string[] {
  try {
    return readdirSync(path.join(root, folder)).filter((file) => file.endsWith(".go"));
  } catch {
    return [];
  }
}

/** The files a Go file cannot be compiled without: the rest of its package, and the packages it imports. */
function packagesOf(files: ReadonlyMap<string, string[]>, file: string, module: string): string[] {
  const folders = new Set([path.posix.dirname(file), ...(files.get(file) ?? []).filter((target) => target.startsWith(`${module}/`)).map((target) => target.slice(module.length + 1))]);
  return [...files.keys()].filter((other) => other !== file && folders.has(path.posix.dirname(other)));
}

/** go.mod with the modules the new files import and the project lacks. No line that is there changes. */
function withModules(root: string, tree: Tree, imports: ReadonlySet<string>): Pick<FoundationPlan, "edits" | "dependencies" | "versions"> {
  const text = readFileSync(path.join(root, "go.mod"), "utf8");
  const [ours, theirs] = [requirements(text), requirements(tree.get("go.mod")!.contents.toString("utf8"))];
  const declared = new Map([...ours.indirect, ...ours.direct]);
  const wanted = [...theirs.direct].filter(([module]) => [...imports].some((target) => target === module || target.startsWith(`${module}/`)));
  const missing = wanted.filter(([module]) => !declared.has(module));
  const dependencies = missing.map(([module, version]) => `${module}@${version}`).sort();
  if (missing.length === 0) return { edits: new Map(), dependencies, versions: [] };
  const lines = missing.map(([module, version]) => `\t${module} ${version}`).join("\n");
  const edits: Array<[string, TreeFile]> = [["go.mod", { contents: Buffer.from(`${text.trimEnd()}\n\nrequire (\n${lines}\n)\n`), executable: false }]];
  return { edits: new Map(edits), dependencies, versions: [] };
}

/** The migration Praxis adds, by its name in the project's folder. */
export const isPraxisMigration = (file: string): boolean => /^\d+_praxis_core(\.(up|down))?\.sql$/.test(path.posix.basename(file));

/** The last migration the project had before the adoption, as its tool counts. */
export const lastVersion = (migrations: readonly string[]): string => {
  const own = migrations.filter((file) => !isPraxisMigration(file)).map((file) => BigInt(migrationVersionOf(file) ?? 0));
  return String(own.reduce((most, item) => (item > most ? item : most), BigInt(0)));
};

export const toolModule = (state: Pick<GinState, "migrationTool">) => MIGRATION_TOOLS[state.migrationTool.name].module;

/* -------------------------------------------------- the settings it keeps */

/** A copy of the tree, and how to change a file of it. */
function editor(tree: Tree): { changed: Tree; change: (file: string, edit: (text: string) => string) => void } {
  const changed = new Map(tree);
  return {
    changed,
    change(file, edit) {
      const written = tree.get(file);
      if (!written) throw new Error(`The Gin template no longer has ${file}.`);
      changed.set(file, { ...written, contents: Buffer.from(edit(written.contents.toString("utf8"))) });
    },
  };
}

const once = (text: string, from: string | RegExp, to: string): string => {
  if (text.split(from).length !== 2) throw new Error(`The Gin template's internal/http or cmd/api no longer has this once: ${String(from)}`);
  return text.replace(from, () => to);
};

/**
 * The reference with today's behaviour. Praxis's protections can be left out
 * one by one (httpx.Without), and cmd/api leaves out all of them: the project
 * has its own or none. Tests that give no Without get Praxis's own engine, so
 * the copied tests and the ones the generators write stay as they are. Paths,
 * proxies and timeouts are treated as in the old code.
 */
export function withSettings(tree: Tree, { server, engine, trustedProxies, pool }: ServerSettings): Tree {
  const { changed, change } = editor(tree);
  const values = { ...ENGINE_DEFAULTS, ...engine };
  const redirects = values.RedirectTrailingSlash === "true";
  change("internal/http/server.go", (text) => {
    let result = once(text, "	// Middleware from capabilities wired in cmd/api, run after the baseline and before the routes.\n", "	// Without leaves out parts of the baseline; cmd/api says which this API does without.\n	Without Without\n	// Middleware from the application and its capabilities, wired in cmd/api, run after the baseline and before the routes.\n");
    result = once(result, "// New builds the Gin engine without listening", `// Without names parts of the baseline that are left out. This API did not have them when it
// adopted Praxis (docs/decisions). To turn one on, take it out of cmd/api/main.go, as a change of its own.
type Without struct {
	AccessLog       bool
	SecurityHeaders bool
	CORS            bool
	RateLimits      bool
	BodyLimit       bool
	// RequestIDHeader is X-Request-ID on every answer; the ID is in the log lines and the error envelope either way.
	RequestIDHeader bool
	// NotFound leaves an unknown path to Gin, or to a NoRoute that cmd/api sets.
	NotFound bool
}

// New builds the Gin engine without listening`);
    // Gin's settings, as the old code had them.
    const settings = Object.entries(values).filter(([name, value]) => value !== ENGINE_DEFAULTS[name] && isConstant(value));
    result = once(result, /\t\/\/ [^\n]*paths match exactly[^\n]*\n(?:\tengine\.\w+ = \w+\n)+/, settings.length ? `	// As before the adoption.\n${settings.map(([name, value]) => `	engine.${name} = ${value}\n`).join("")}` : "	// Paths are matched as Gin does by default, as before the adoption.\n");
    const proxies = trustedProxies === null ? "	// Gin's default, as before the adoption: X-Forwarded-For is believed whoever sends it.\n"
      : isConstant(trustedProxies) ? `	// As before the adoption.\n	if err := engine.SetTrustedProxies(${trustedProxies}); err != nil {\n		return nil, err\n	}\n` : undefined;
    if (proxies) result = once(result, /\tif err := engine\.SetTrustedProxies\([\s\S]*?\n\tif len\(cfg\.HTTP\.TrustedProxies\) == 0 \{\n[^\n]*\n\t\}\n/, proxies);
    result = once(result, /\tengine\.Use\(\n\t\trequestID\([\s\S]*?\n\t\)\n/, `	engine.Use(requestID(opts.Log, parseTrusted(cfg.HTTP.TrustedProxies), !opts.Without.RequestIDHeader))
	if !opts.Without.AccessLog {
		engine.Use(accessLog())
	}
	engine.Use(errorEnvelope(!cfg.IsProduction))
	if !opts.Without.SecurityHeaders {
		engine.Use(securityHeaders(cfg.IsProduction))
	}
	if !opts.Without.CORS {
		engine.Use(cors(cfg.CORS.Origins))
	}
	if !opts.Without.RateLimits {
		engine.Use(
			rateLimit("global", "", cfg.RateLimit.Global, rateLimitStore),
			rateLimit("auth", AuthPrefix, cfg.RateLimit.Auth, rateLimitStore),
		)
	}
	if !opts.Without.BodyLimit {
		engine.Use(bodyLimit(cfg.HTTP.BodyLimitBytes))
	}
	engine.Use(idempotencyMiddleware(opts.Idempotency, cfg.Idempotency.TTL, cfg.Idempotency.Lock, !cfg.IsProduction))
`);
    result = once(result, "	engine.NoRoute(notFound)\n", "	if !opts.Without.NotFound {\n		engine.NoRoute(notFound)\n	}\n");
    const fields = Object.entries(server);
    const width = Math.max(7, ...fields.map(([name]) => name.length)) + 1;
    const line = (name: string, value: string) => `		${`${name}:`.padEnd(width)} ${value},\n`;
    const own = fields.filter(([, value]) => isConstant(value));
    result = once(result, /\/\/ Server is the HTTP server with the timeouts from config\.\n[\s\S]*?\n\}\n$/, `// Server is the HTTP server, with the limits this API had before it adopted Praxis${fields.length ? "" : ": none"}.
// A long answer or a load balancer may depend on them.${own.length < fields.length ? `\n// Take over ${fields.filter(([, value]) => !isConstant(value)).map(([name]) => name).join(", ")} from the old code too.` : ""}
func Server(cfg config.HTTP, handler http.Handler) *http.Server {
	return &http.Server{
${line("Addr", "cfg.Address()")}${line("Handler", "handler")}${own.map(([name, value]) => line(name, value)).join("")}	}
}
`);
    // time was for the timeouts from config alone.
    return /\btime\./.test(result.replace(/^import \([\s\S]*?^\)/m, "")) ? result : once(result, '	"time"\n', "");
  });
  change("internal/http/server_test.go", (text) => (redirects ? once(text, "	// Paths match exactly: no trailing-slash redirect.\n	require.Equal(t, http.StatusNotFound, f.do(http.MethodGet, LivePath+\"/\", \"\", nil).Code)\n", "	// A trailing slash is redirected, as before the adoption.\n	require.Equal(t, http.StatusMovedPermanently, f.do(http.MethodGet, LivePath+\"/\", \"\", nil).Code)\n") : text));
  change("cmd/api/main.go", (text) => withoutIdempotency(once(once(text, "		Middleware:     middleware,\n", `		Middleware:     middleware,
		// What this API did not have before it adopted Praxis (docs/decisions). Nor is there an Idempotency
		// store here: it would send a stored answer before a handler checks who asks.
		Without: httpx.Without{AccessLog: true, SecurityHeaders: true, CORS: true, RateLimits: true, BodyLimit: true, RequestIDHeader: true, NotFound: true},
`), "	// Capability middleware (internal/http runs it after the baseline, before the routes).\n", "	// The application's own middleware, in its old order, recovery included; then what capabilities add.\n	// internal/http runs it after the baseline, before the routes.\n")));
  change("internal/http/middleware.go", (text) => once(once(text, "func requestID(base *slog.Logger, trusted trustedPeers) gin.HandlerFunc {", "// With answer, the response has it too.\nfunc requestID(base *slog.Logger, trusted trustedPeers, answer bool) gin.HandlerFunc {"), "		c.Header(RequestIDHeader, id)\n", "		if answer {\n			c.Header(RequestIDHeader, id)\n		}\n"));
  change("internal/platform/database/database.go", (text) => {
    let result = once(text, "	poolConfig.MaxConns = cfg.PoolMax\n	poolConfig.ConnConfig.ConnectTimeout = cfg.ConnectTimeout\n", `${ownPool(pool)}	if cfg.PoolMax > 0 {
		poolConfig.MaxConns = cfg.PoolMax
	}
	if cfg.ConnectTimeout > 0 {
		poolConfig.ConnConfig.ConnectTimeout = cfg.ConnectTimeout
	}
`);
    result = once(result, /\tif poolConfig\.ConnConfig\.RuntimeParams == nil \{\n[\s\S]*?RuntimeParams\["statement_timeout"\] = [^\n]*\n/, `	// Bounds every statement on every pooled connection.
	if cfg.StatementTimeout > 0 {
		if poolConfig.ConnConfig.RuntimeParams == nil {
			poolConfig.ConnConfig.RuntimeParams = map[string]string{}
		}
		poolConfig.ConnConfig.RuntimeParams["statement_timeout"] = strconv.FormatInt(cfg.StatementTimeout.Milliseconds(), 10)
	}
`);
    return once(result, "	ctx, cancel := context.WithTimeout(ctx, d.cfg.ConnectTimeout)\n	defer cancel()\n", `	if limit := d.pool.Config().ConnConfig.ConnectTimeout; limit > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, limit)
		defer cancel()
	}
`);
  });
  return changed;
}

/** Where the settings the old code gave its pool belong. */
const ownPool = (pool: ServerSettings["pool"]): string => `	// DATABASE_POOL_MAX, DATABASE_CONNECT_TIMEOUT_MS and DATABASE_STATEMENT_TIMEOUT_MS count only when they are set.
	// This API had none of them before it adopted Praxis: pgx's defaults and the parameters of the address decide.
${Object.keys(pool).length ? `	// Take over from the old code, before these three: ${Object.entries(pool).map(([name, value]) => `${name} (${value.replace(/\s+/g, " ")})`).join(", ")}.\n` : ""}`;

/**
 * Praxis's Idempotency store is left out. Its middleware answers a repeated
 * request before the handlers run, so in an application that checks its
 * session there, a stored answer would go to somebody who is not signed in.
 */
function withoutIdempotency(text: string): string {
  let result = once(text, "	idempotencyStore := idempotency.NewPostgres(db.Pool())\n	lifecycle.Register(lc, idempotency.NewPurger(idempotencyStore, log, 15*time.Minute))\n", "");
  result = once(result, "		Idempotency:    idempotencyStore,\n", "");
  return once(result, /\t"[^"\n]+\/internal\/platform\/idempotency"\n/, "");
}

/**
 * internal/config for the present hosting: the port and the database address
 * it gives, and no opinion of Praxis's on a variable the application already
 * reads itself.
 */
function withConfiguration(tree: Tree, { app, environment, databaseVariable }: Pick<GinState, "app" | "environment" | "databaseVariable">): Tree {
  const { changed, change } = editor(tree);
  const taken = sharedVariables(environment);
  change("internal/config/config.go", (text) => {
    let result = once(text, "const DefaultPort = 8080\n", `const DefaultPort = ${app.port}\n`);
    result = once(result, 'r.integer("DATABASE_POOL_MAX", 10,', 'r.integer("DATABASE_POOL_MAX", 0,');
    result = once(result, 'r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 5_000,', 'r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 0,');
    result = once(result, 'r.milliseconds("DATABASE_CONNECT_TIMEOUT_MS", 5_000,', 'r.milliseconds("DATABASE_CONNECT_TIMEOUT_MS", 0,');
    // pgx also reads "host=db dbname=shop", and what works today must not be refused.
    result = once(result, "	case !postgresURL.MatchString(raw):\n", '	case !postgresURL.MatchString(raw) && !strings.Contains(raw, "="):\n');
    if (databaseVariable !== "DATABASE_URL") result = once(result, '	raw := r.value("DATABASE_URL")\n', `	raw := r.value("DATABASE_URL")\n	if raw == "" {\n		raw = r.value("${databaseVariable}") // the name this API's hosting sets\n	}\n`);
    if (taken.length) result = once(result, "// Load reads, validates and types the environment.", `// Except is getenv without some variables. The application read them before it adopted Praxis, with rules
// of its own; Load would give them another meaning, and refuse values that work today.
func Except(getenv Getenv, names ...string) Getenv {
	return func(key string) string {
		for _, name := range names {
			if key == name {
				return ""
			}
		}
		return getenv(key)
	}
}

// Load reads, validates and types the environment.`);
    return result;
  });
  change("internal/config/config_test.go", (text) => once(text, 'cfg.HTTP.Address() != ":8080"', `cfg.HTTP.Address() != ":${app.port}"`));
  change("cmd/api/main_test.go", (text) => once(text, '{"", "", "http://127.0.0.1:8080/', `{"", "", "http://127.0.0.1:${app.port}/`));
  change("README.md", (text) => once(text, "`PORT` is the listen port (8080 by default)", `\`PORT\` is the listen port (${app.port} by default)`));
  // Values to copy: empty ones keep what the application does today.
  change(".env.example", (text) => text.replace(/^(DATABASE_(?:POOL_MAX|CONNECT_TIMEOUT_MS|STATEMENT_TIMEOUT_MS)=).*$/gm, "$1").replace(/^PORT=8080$/m, `PORT=${app.port}`));
  if (taken.length) {
    const names = taken.map((name) => `"${name}"`).join(", ");
    change("cmd/api/main.go", (text) => once(text, "	cfg, err := config.Load(os.Getenv)\n", `	// The application reads these itself; Praxis's own meaning of them does not count here.\n	cfg, err := config.Load(config.Except(os.Getenv, ${names}))\n`));
    change("cmd/migrate/main.go", (text) => once(text, "config.LoadDatabase(os.Getenv)", `config.LoadDatabase(config.Except(os.Getenv, ${names}))`));
  }
  return changed;
}

/** What config.Load of the template reads (internal/config/config.go), but for what means the same in every application: the address of the database and the port. */
const PRAXIS_VARIABLES = [
  "APP_ENV", "AUTH_RATE_LIMIT_MAX", "AUTH_RATE_LIMIT_WINDOW_MS", "CORS_ORIGIN", "DATABASE_CONNECT_TIMEOUT_MS", "DATABASE_POOL_MAX", "DATABASE_STATEMENT_TIMEOUT_MS", "HEALTH_CHECK_TIMEOUT_MS",
  "HTTP_BODY_LIMIT_BYTES", "HTTP_HEADERS_TIMEOUT_MS", "HTTP_KEEP_ALIVE_TIMEOUT_MS", "HTTP_REQUEST_TIMEOUT_MS", "IDEMPOTENCY_TTL_SECONDS", "LOG_LEVEL", "RATE_LIMIT_MAX", "RATE_LIMIT_WINDOW_MS",
  "SHUTDOWN_DRAIN_TIMEOUT_MS", "SHUTDOWN_TASK_TIMEOUT_MS", "TRUSTED_PROXIES",
];

/** Those the application had before the adoption, with a meaning of its own. */
export const sharedVariables = (environment: Readonly<Record<string, string>>): string[] => PRAXIS_VARIABLES.filter((name) => name in environment);
