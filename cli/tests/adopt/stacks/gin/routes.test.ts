import { describe, expect, it } from "vitest";
import { findRoutes } from "../../../../src/adopt/stacks/gin/routes";
import { readSettings, changedSettings } from "../../../../src/adopt/stacks/gin/settings";
import { GoProject, parseGo, readGo, requirements } from "../../../../src/adopt/stacks/gin/source";

/* Reading Go: tokens and declarations, the routes a Gin application registers, and what it tells its server. */

const project = (files: Record<string, string>) => new GoProject(new Map(Object.entries(files)), "example.org/app");
const paths = (files: Record<string, string>) => findRoutes(project(files)).routes.map((route) => `${route.method} ${route.path}`);
const app = (body: string, more = "", imports = "") => ({ "main.go": `package main\n\nimport (\n\t"github.com/gin-gonic/gin"\n${imports})\n\n${more}\nfunc main() {\n${body}\n}\n` });

describe("the routes of a Gin application", () => {
  it.each<[string, Record<string, string>, string[]]>([
    ["groups in groups, with and without slashes", app('r := gin.Default()\nv1 := r.Group("/v1/")\nusers := v1.Group("users")\nusers.GET("", h)\nusers.GET("/", h)\nusers.GET("/:id/", h)\nr.GET("/", h)', "func h(c *gin.Context) {}"), ["GET /", "GET /v1/users", "GET /v1/users/", "GET /v1/users/:id/"]],
    ["every way to register", app('r := gin.New()\nr.Handle("PATCH", "/a", h)\nr.Handle(http.MethodPut, "/a", h)\nr.Match([]string{"GET", "HEAD"}, "/b", h)\nr.Any("/c", h)\nr.Static("/files", "./files")\nr.StaticFile("/robots.txt", "x")\nr.GET("/d", a, b, h).POST("/d", h)', "", '\t"net/http"\n'), ["GET /b", "GET /d", "GET /files/*filepath", "GET /robots.txt", "HEAD /b", "PATCH /a", "POST /d", "PUT /a", "ALL /c"]],
    ["constants and texts that are joined", { ...app('r := gin.New()\nprefix := base + "/x"\nr.GET(prefix+"/y", h)\nr.GET(paths.Users, h)\nr.GET(paths.Users+"/:id", h)', 'const base = "/api"\n', '\t"example.org/app/paths"\n'), "paths/paths.go": 'package paths\n\nconst (\n\tUsers = "/users"\n)\n' }, ["GET /api/x/y", "GET /users", "GET /users/:id"]],
    ["a router that is handed on, through functions, methods and chains", { ...app('r := gin.New()\nusers.Register(r.Group("/users"))\norders.New(nil).Mount(r.Group("/orders"), nil)\nsetup(r)', 'func setup(r gin.IRouter) {\n\tr.GET("/health", h)\n}\n', '\t"example.org/app/users"\n\t"example.org/app/orders"\n'),
      "users/users.go": 'package users\n\nimport "github.com/gin-gonic/gin"\n\nfunc Register(rg *gin.RouterGroup) {\n\trg.GET("/:id", get)\n}\nfunc get(c *gin.Context) {}\n',
      "orders/orders.go": 'package orders\n\nimport "github.com/gin-gonic/gin"\n\ntype Handler struct{}\n\nfunc New(x any) *Handler { return &Handler{} }\nfunc (h *Handler) Mount(rg *gin.RouterGroup, x any) {\n\trg.POST("", h.Create)\n}\nfunc (h *Handler) Create(c *gin.Context) {}\n' }, ["GET /health", "GET /users/:id", "POST /orders"]],
    ["a router in a field, used before it is made", app('s := &Server{}\ns.setup()\ns.routes()', 'type Server struct{ router *gin.Engine }\n\nfunc (s *Server) routes() {\n\tapi := s.router.Group("/api")\n\t{\n\t\tapi.GET("/a", h)\n\t}\n\tif debug {\n\t\tapi.GET("/debug", h)\n\t}\n}\nfunc (s *Server) setup() { s.router = gin.New() }\n'), ["GET /api/a", "GET /api/debug"]],
    ["an engine another function makes", app('r := engine()\nr.GET("/b", h)', 'func engine() *gin.Engine {\n\tr := gin.New()\n\tr.GET("/a", h)\n\treturn r\n}\n'), ["GET /a", "GET /b"]],
    ["nothing that is commented out, in a text, or another library's", app('r := gin.New()\n// r.GET("/no", h)\n/* r.GET("/no", h) */\nlog("r.GET(\\"/no\\", h)", `\nr.GET("/no", h)`)\nclient.GET("/no", h)\nr.GET("/yes", h)'), ["GET /yes"]],
  ])("%s", (_name, files, expected) => {
    expect(paths(files).sort()).toEqual([...expected].sort());
  });

  it("knows what stands before a handler, and which function it is", () => {
    const { routes } = findRoutes(project(app('r := gin.New()\nr.GET("/open", h)\nr.Use(RequestID())\nadmin := r.Group("/admin", auth.SignedIn, auth.RequireRole("admin"))\nadmin.GET("/users", limit(10), s.users.List)\nr.GET("/wrapped", signed(show))\nr.GET("/here", func(c *gin.Context) {})', 'func show(c *gin.Context) {}\nfunc signed(h gin.HandlerFunc) gin.HandlerFunc { return h }\n')));
    const by = Object.fromEntries(routes.map((route) => [route.path, route]));
    expect(by["/open"].guards).toEqual([]);
    expect(by["/admin/users"].guards.map((guard) => guard.text)).toEqual(["RequestID()", "SignedIn", 'RequireRole("admin")', "limit(10)"]);
    expect(by["/admin/users"].guards[2].values).toEqual(["admin"]);
    expect(by["/admin/users"].handler?.name).toBe("List");
    expect(by["/wrapped"]).toMatchObject({ handler: { name: "show" }, guards: [{ name: "RequestID" }, { name: "signed" }] });
    expect(by["/here"].handler).toMatchObject({ name: "", file: "main.go" });
  });

  it("reports a path that is made at run time, and a function nobody hands a router", () => {
    const found = findRoutes(project(app('r := gin.New()\nfor _, name := range names() {\n\tr.GET("/by/"+name, h)\n}', 'func lost(r *gin.RouterGroup) {\n\tr.GET("/lost", h)\n}\n')));
    expect(found.routes).toEqual([]);
    expect(found.unread).toEqual(["main.go:14"]);
    expect(found.unmounted).toMatchObject([{ method: "GET", path: "/lost", source: "main.go:8" }]);
  });
});

describe("the settings of the server and of Gin", () => {
  const server = (engine: string, fields: string) => readSettings(project(app(`r := gin.New()\n${engine}\nsrv := &http.Server{Addr: ":80", Handler: r, ${fields}}\n_ = &http.Server{Addr: ":9090", Handler: metrics, ReadTimeout: time.Second}`, "", '\t"net/http"\n\t"time"\n')), new Set([""]));

  it("are read, without the server for metrics and without what is Gin's default", () => {
    expect(server('r.RedirectTrailingSlash = false\nr.HandleMethodNotAllowed = false\n_ = r.SetTrustedProxies([]string{"10.0.0.0/8"})', "WriteTimeout: 2 * time.Minute"))
      .toEqual({ server: { WriteTimeout: "2 * time.Minute" }, engine: { RedirectTrailingSlash: "false" }, trustedProxies: '[]string{"10.0.0.0/8"}', pool: {} });
  });

  it("are compared: one that came, went or changed, but not one that is read from the configuration now", () => {
    const before = server("r.RemoveExtraSlash = true", "IdleTimeout: time.Minute");
    expect(changedSettings(before, before)).toEqual([]);
    expect(changedSettings(before, server("r.RemoveExtraSlash = cfg.Extra", "IdleTimeout: cfg.Idle"))).toEqual([]);
    expect(changedSettings(before, server("r.ForwardedByClientIP = false\n_ = r.SetTrustedProxies(nil)", "IdleTimeout: time.Hour, WriteTimeout: cfg.Write"))).toEqual([
      { setting: "http.Server.IdleTimeout", before: "time.Minute", now: "time.Hour" },
      { setting: "http.Server.WriteTimeout", before: "not set", now: "cfg.Write" },
      { setting: "engine.ForwardedByClientIP", before: "true", now: "false" },
      { setting: "engine.RemoveExtraSlash", before: "true", now: "false" },
      { setting: "engine.SetTrustedProxies", before: "not called", now: "nil" },
    ]);
  });
});

describe("the settings of the pool, and which server is the API's", () => {
  const read = (files: Record<string, string>) => readSettings(project(files), new Set(["", "cmd/api", "internal/http", "db"]));
  const db = (body: string) => read({ "db/db.go": `package db\n\nimport "github.com/jackc/pgx/v5/pgxpool"\n\nfunc Open(url string) error {\n\tcfg, err := pgxpool.ParseConfig(url)\n${body}\n}\n` }).pool;
  const old = db('if cfg.MaxConns > 10 { cfg.MaxConns = 10 }\ncfg.ConnConfig.RuntimeParams["search_path"] = "shop"\ncfg.AfterConnect = func(ctx context.Context, c *pgx.Conn) error { return nil }');

  it("reads what the pool is given: numbers, parameters of a session and functions", () => {
    expect(old).toEqual({ MaxConns: "10", "RuntimeParams[search_path]": '"shop"', AfterConnect: "a function" });
  });

  it("does not take a value that counts only when somebody sets it, but takes the default of Praxis's own variables", () => {
    const own = 'if c.PoolMax > 0 {\n cfg.MaxConns = c.PoolMax\n}\nif c.Limit > 0 {\nif cfg.ConnConfig.RuntimeParams == nil {\ncfg.ConnConfig.RuntimeParams = map[string]string{}\n}\ncfg.ConnConfig.RuntimeParams["statement_timeout"] = text(c.Limit.Milliseconds())\n}';
    expect(db(own)).toEqual({});
    expect(db(`${own}\nc.Limit = r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 0, 0)`)).toEqual({});
    const limited = db(`${own}\nc.Limit = r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 5_000, 0)`);
    const settings = (pool: Record<string, string>) => ({ server: {}, engine: {}, trustedProxies: null, pool });
    expect(changedSettings(settings(old), settings({ ...old, ...limited }))).toEqual([{ setting: "pgxpool.Config.RuntimeParams[statement_timeout]", before: "not set", now: "5000 ms (DATABASE_STATEMENT_TIMEOUT_MS when it is not set)" }]);
    expect(changedSettings(settings(old), settings({ MaxConns: "cfg.PoolMax" })).map((item) => item.setting)).toEqual(["pgxpool.Config.AfterConnect", "pgxpool.Config.RuntimeParams[search_path]"]);
  });

  it("takes the API's server, wherever the one for metrics is written, and what is set after it", () => {
    const metrics = 'package main\n\nimport "net/http"\n\nfunc run() {\n\tside := &http.Server{Addr: ":" + app.MetricsPort, Handler: numbers, ReadHeaderTimeout: time.Second}\n}\n';
    const server = 'package httpx\n\nimport "net/http"\n\nfunc Server(h http.Handler) *http.Server {\n\tserver := &http.Server{Addr: ":1", Handler: h}\n\tserver.IdleTimeout = time.Minute\n\treturn server\n}\n';
    expect(read({ "cmd/api/main.go": metrics, "internal/http/server.go": server }).server).toEqual({ IdleTimeout: "time.Minute" });
  });
});

describe("the middleware cmd/api hands to internal/http", () => {
  it("stands before every route, through the options and a list that grows", () => {
    const files = {
      "cmd/api/main.go": 'package main\n\nimport (\n\t"github.com/gin-gonic/gin"\n\thttpx "example.org/app/internal/http"\n)\n\nfunc run() {\n\tmiddleware := []gin.HandlerFunc{gin.Recovery(), httpx.Count()}\n\tmiddleware = append(middleware, httpx.Tenant("a"))\n\trouter, err := buildRouter(httpx.Options{Log: log, Middleware: middleware}, deps)\n}\n',
      "cmd/api/routes.go": 'package main\n\nimport (\n\t"github.com/gin-gonic/gin"\n\thttpx "example.org/app/internal/http"\n)\n\nfunc buildRouter(opts httpx.Options, deps dependencies) (*gin.Engine, error) {\n\tengine, err := httpx.New(opts)\n\tengine.GET("/a", h)\n\treturn engine, nil\n}\n',
      "internal/http/server.go": 'package httpx\n\nimport "github.com/gin-gonic/gin"\n\nfunc New(opts Options) (*gin.Engine, error) {\n\tengine := gin.New()\n\tengine.Use(requestID())\n\tengine.Use(opts.Middleware...)\n\treturn engine, nil\n}\n',
    };
    const [route] = findRoutes(project(files)).routes;
    expect(route.guards.map((guard) => guard.text)).toEqual(["requestID()", "Recovery()", "Count()", 'Tenant("a")']);
  });
});

describe("reading Go", () => {
  it("adds the semicolons Go adds, and keeps texts, runes and numbers", () => {
    const values = parseGo('a := `raw\n"x"` // note\nif b == \'\\n\' {\n\treturn 1_000 /* two\nlines */\n}\n').map((node) => (node.kind === "{" ? node.items.map((item) => item.value) : node.value));
    expect(values).toEqual(["a", ":=", 'raw\n"x"', ";", "if", "b", "==", "\n", ["return", "1000", ";"], ";"]);
  });

  it("knows the declarations of a file", () => {
    const file = readGo("shop/order.go", '//go:build !dev\n\npackage shop\n\nimport (\n\tpg "github.com/jackc/pgx/v5"\n\t"github.com/coreos/go-oidc/v3/oidc"\n)\n\nconst (\n\tA, B = 1, 2\n)\n\nvar zero Order\n\ntype Order struct {\n\tpg.Row\n\tID, Code string `json:"id"`\n\tLines []struct{ N int }\n}\n\nfunc (o *Order[T]) Total(ctx, x Ctx, more ...int) (sum map[string]interface{}, err error) {\n\treturn nil, nil\n}\nfunc external(int) bool\n');
    expect(file).toMatchObject({ package: "shop", folder: "shop", tags: "!dev", imports: new Map([["pg", "github.com/jackc/pgx/v5"], ["oidc", "github.com/coreos/go-oidc/v3/oidc"]]) });
    expect(file.values.map((value) => value.names)).toEqual([["A", "B"], ["zero"]]);
    expect(file.types[0].fields?.map(({ name, tag }) => [name, tag])).toEqual([["Row", undefined], ["ID", 'json:"id"'], ["Code", 'json:"id"'], ["Lines", undefined]]);
    expect(file.functions.map(({ name, receiver, parameters }) => [name, receiver?.type, parameters.map((item) => item.name)])).toEqual([["Total", "Order", ["ctx", "x", "more"]], ["external", undefined, [""]]]);
    expect(file.functions[0].body.length).toBeGreaterThan(0);
  });

  it("tells the modules a project asks for from those that come with them", () => {
    const { direct, indirect } = requirements("module x\n\nrequire github.com/a/b v1.2.3\n\nrequire (\n\tgorm.io/gorm v1.0.0\n\tgo.mongodb.org/mongo-driver/v2 v2.5.0 // indirect\n)\nexclude (\n\tgithub.com/c/d v1.0.0\n)\n");
    expect([...direct]).toEqual([["github.com/a/b", "v1.2.3"], ["gorm.io/gorm", "v1.0.0"]]);
    expect([...indirect.keys()]).toEqual(["go.mongodb.org/mongo-driver/v2"]);
  });
});
