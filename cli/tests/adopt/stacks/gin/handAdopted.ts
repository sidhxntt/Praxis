import { cpSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detect } from "../../../../src/adopt/detect";
import { handOver, writeReference } from "../../../../src/adopt/handover";
import { GIN } from "../../../../src/adopt/stacks/gin/index";
import type { GinDetected } from "../../../../src/adopt/stacks/gin/detect";
import type { GinState } from "../../../../src/adopt/stacks/gin/state";
import { asConfigV4 } from "../../../../src/config/resolver";
import { validateConfig } from "../../../../src/config/schema";
import { repository, write } from "../../helpers";

export const FLAT = path.resolve(__dirname, "fixtures/gin-flat");
export const ADOPTED = path.resolve(__dirname, "fixtures/gin-flat-adopted");

/** Files that would be long or read as the repository's own if they were in the fixture. */
const BESIDE = { "go.sum": "", ".gitignore": ".env\nbin/\n" };

/** The flat Gin API as a committed repository, with these files changed. */
export const shed = (changes: Readonly<Record<string, string | null>> = {}, options: Parameters<typeof repository>[1] = {}): Promise<string> =>
  repository({ ...BESIDE, ...changes }, { ...options, fixture: FLAT });

const text = (file: string) => readFileSync(path.join(FLAT, file), "utf8");

/** The same with goose: one file for each migration, embedded, and applied as the application starts. */
export function withGoose(table?: string): Record<string, string | null> {
  const both = (name: string) => `-- +goose Up\n-- +goose StatementBegin\n${text(`migrations/${name}.up.sql`)}-- +goose StatementEnd\n\n-- +goose Down\n${text(`migrations/${name}.down.sql`)}`;
  return {
    migrations: null,
    "internal/store/migrations/00001_init.sql": both("000001_init"),
    "internal/store/migrations/00002_loans.sql": both("000002_loans"),
    "internal/store/migrate.go": `package store

import (
	"context"
	"embed"

	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
)

//go:embed migrations/*.sql
var migrations embed.FS

// Migrate brings the database up to date.
func (s *Store) Migrate(ctx context.Context) error {
	db := stdlib.OpenDBFromPool(s.pool)
	defer func() { _ = db.Close() }()
	goose.SetBaseFS(migrations)
${table ? `	goose.SetTableName("${table}")\n` : ""}	if err := goose.SetDialect("postgres"); err != nil {
		return err
	}
	return goose.UpContext(ctx, db, "migrations")
}
`,
    "go.mod": text("go.mod").replace("go 1.25.0", "go 1.26.0").replace("v5 v5.13.0\n", "v5 v5.13.0\n	github.com/pressly/goose/v3 v3.30.2\n"),
    "cmd/server/main.go": text("cmd/server/main.go").replace("	defer pool.Close()\n", "	defer pool.Close()\n	if err := store.New(pool).Migrate(context.Background()); err != nil {\n		log.Fatal(err)\n	}\n"),
    // Its own tests migrate as well.
    "internal/store/store_test.go": text("internal/store/store_test.go").replace("	s := New(pool)\n", "	s := New(pool)\n	if err := s.Migrate(ctx); err != nil {\n		t.Fatal(err)\n	}\n"),
    Makefile: text("Makefile").replace(/^migrate:\n\t.*\n/m, ""),
  };
}

/** An adoption that is in stage 3, without running anything. */
export async function inMove(root: string, changes: Partial<GinState> = {}): Promise<{ state: GinState; detected: GinDetected }> {
  const { detected, blockers } = await detect(root);
  if (blockers.length) throw new Error(JSON.stringify(blockers));
  const own = detected as GinDetected;
  const config = validateConfig(GIN.propose(own));
  const start = GIN.begin(own, asConfigV4(config), "0123456789abcdef", "2.7.0") as GinState;
  const plan = await GIN.plan(root, config, own, start);
  await write(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString("utf8")])));
  return { detected: own, state: { ...start, stage: "move", exclude: GIN.exclude(own, plan.tree), foundation: [...plan.files.keys()], ...changes } };
}

/** The flat API, adopted by hand and given its records, without running anything. */
export async function adoptedByHand(changes: Readonly<Record<string, string | null>> = {}, options: Parameters<typeof repository>[1] = {}): Promise<{ root: string; state: GinState; detected: GinDetected; records: string[] }> {
  const root = await shed(changes, options);
  const { state, detected } = await inMove(root);
  moveCode(root, await writeReference(root, state), state);
  return { root, state, detected, records: [...(await handOver(root, state)).keys()].sort() };
}

/*
 * The agent's work in stage 3 on the flat fixture, done by hand: the code
 * moved into modules (fixtures/gin-flat-adopted), and what the steps say to
 * copy from the reference folder and merge. It reads the reference, so a
 * template change shows here instead of leaving an old copy.
 */
export function moveCode(root: string, ref: string, state: Pick<GinState, "migrationFolder" | "migratesAtStart">): void {
  const at = (file: string) => path.join(root, file);
  const w = (file: string, contents: string) => { mkdirSync(path.dirname(at(file)), { recursive: true }); writeFileSync(at(file), contents); };
  const read = (file: string) => readFileSync(at(file), "utf8");
  const reference = (file: string) => readFileSync(path.join(ref, file), "utf8");
  const adopted = (file: string) => readFileSync(path.join(ADOPTED, file), "utf8");
  const edit = (contents: string, pairs: Array<[string, string]>) => pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The template no longer has this once: ${from}`);
    return result.replace(from, () => to);
  }, contents);

  // The migrations, as they are, and the tables Praxis added in stage 2 with them.
  if (state.migrationFolder !== "db/migrations") {
    mkdirSync(at("db/migrations"), { recursive: true });
    for (const file of readdirSync(at(state.migrationFolder))) renameSync(path.join(at(state.migrationFolder), file), path.join(at("db/migrations"), file));
  }
  for (const file of ["cmd/server", "internal/api", "internal/store", "internal/fees", "migrations"]) rmSync(at(file), { recursive: true, force: true });
  for (const file of ["cmd/api", "cmd/migrate", "db/migrations.go", "internal/config", "internal/http", "internal/platform", ".golangci.yml", ".go-arch-lint.yml", ".dockerignore", ".gitignore", "docker-compose.yml", "Dockerfile", "Makefile", "docs/operations.md"]) cpSync(path.join(ref, file), at(file), { recursive: true });
  cpSync(path.join(ADOPTED, "internal"), at("internal"), { recursive: true });

  /* ------------------------------------------------------------- cmd/api */
  w("cmd/api/routes.go", edit(reference("cmd/api/routes.go"), [
    ['	"github.com/acme/toolshed/internal/platform/locks"\n\n	"github.com/acme/toolshed/internal/modules/examples"\n', '	"github.com/acme/toolshed/internal/modules/loans"\n	"github.com/acme/toolshed/internal/modules/members"\n	"github.com/acme/toolshed/internal/modules/tools"\n	"github.com/acme/toolshed/internal/platform/locks"\n'],
    ["	Config config.Config\n	DB     *pgxpool.Pool\n	Locks  *locks.Locks\n	Log    *slog.Logger\n", "	Config      config.Config\n	Application config.Application\n	DB          *pgxpool.Pool\n	Locks       *locks.Locks\n	Log         *slog.Logger\n"],
    ["	registerRoutes(engine, deps)\n	return engine, nil\n", "	httpx.RegisterPlainHealth(engine)\n	registerRoutes(engine, deps)\n	return engine, nil\n"],
    ["	examples.Register(api, examples.NewService(examples.NewRepository(deps.DB)))\n", "	people := members.NewService(members.NewRepository(deps.DB), deps.Application.AdminName)\n	shed := tools.NewService(tools.NewRepository(deps.DB))\n	signedIn := members.SignedIn(people)\n	members.Register(api, people)\n	tools.Register(api, shed, signedIn, members.RequireRole(\"admin\"))\n	loans.Register(api, loans.NewService(loans.NewRepository(deps.DB), shed), signedIn)\n"],
    ["	_, _ = api, deps\n", ""],
  ]));
  const migrate: Array<[string, string]> = state.migratesAtStart ? [
    ['	"github.com/acme/toolshed/internal/config"\n', '	"github.com/acme/toolshed/db"\n	"github.com/acme/toolshed/internal/config"\n'],
    ["	db, err := database.New(cfg.Database)\n", "	store, err := database.New(cfg.Database)\n"],
    ["	lifecycle.Register(lc, db)\n	health.Add(httpx.Check{Name: \"database\", Run: db.Check})\n", "	// As before the adoption, the API brings its database up to date when it starts.\n	if _, err := database.Migrate(ctx, store.Pool(), db.Migrations(), log); err != nil {\n		log.Error(\"startup failed\", \"error\", err)\n		return 1\n	}\n	lifecycle.Register(lc, store)\n	health.Add(httpx.Check{Name: \"database\", Run: store.Check})\n"],
    ["DB: db.Pool(), Locks: locks.New(db.Pool())", "DB: store.Pool(), Locks: locks.New(store.Pool())"],
  ] : [];
  w("cmd/api/main.go", edit(reference("cmd/api/main.go"), [
    ["	// @praxis:config\n", "	application, err := config.LoadApplication(os.Getenv)\n	if err != nil {\n		fmt.Fprintln(os.Stderr, err)\n		return 1\n	}\n	// @praxis:config\n"],
    ["	var middleware []gin.HandlerFunc\n", "	middleware := []gin.HandlerFunc{gin.Recovery()}\n"],
    ["deps := dependencies{Config: cfg, ", "deps := dependencies{Config: cfg, Application: application, "],
    ...migrate,
  ]));
  w("cmd/api/openapi_test.go", edit(reference("cmd/api/openapi_test.go"), [['if path == "/metrics" ||', 'if path == "/healthz" || path == "/metrics" ||']]));

  /* -------------------------------------------------------- the contract */
  const paths = adopted("openapi-paths.yaml");
  const responses = `    Refusal:
      description: Why the request was refused.
      content:
        application/json:
          schema:
            $ref: "#/components/schemas/Refusal"
`;
  const components = `  requestBodies:
    Credentials:
      required: true
      content:
        application/json:
          schema:
            type: object
            required: [name, pin]
            properties:
              name:
                type: string
                maxLength: 40
              pin:
                type: string
                minLength: 6
`;
  w("openapi/openapi.yaml", edit(read("openapi/openapi.yaml"), [
    ["  # @praxis:openapi-paths\n", `${paths}  # @praxis:openapi-paths\n`],
    ["    # @praxis:openapi-schemas\n", `${adopted("openapi-schemas.yaml")}    # @praxis:openapi-schemas\n`],
    ["  parameters:\n    Limit:\n", '  parameters:\n    PathId:\n      name: id\n      in: path\n      required: true\n      schema:\n        type: string\n    Limit:\n'],
    ["    # @praxis:openapi-responses\n", `${responses}    # @praxis:openapi-responses\n`],
    ["  # @praxis:openapi-components\n", `${components}  # @praxis:openapi-components\n`],
    ["http://localhost:8080", "http://localhost:9000"],
  ]));

  /* --------------------------------------------- the image and the rest */
  w("Dockerfile", edit(reference("Dockerfile"), [
    ["COPY --from=build /out/ /\n", "COPY --from=build /out/ /\n# The name the image has always started.\nCOPY --from=build /out/api /usr/local/bin/toolshed\n"],
    ["EXPOSE 8080\n", "EXPOSE 9000\n"],
    ['ENTRYPOINT ["/api"]', 'CMD ["toolshed"]'],
  ]));
  w("docker-compose.yml", reference("docker-compose.yml").replace(/8080/g, "9000").replace('      PORT: "9000"\n', '      PORT: "9000"\n      ADMIN_NAME: the-keeper\n'));
  w(".env.example", `${reference(".env.example").trimEnd()}\nADMIN_NAME=\n`);
  w("go.mod", edit(read("go.mod"), [["require (\n	github.com/gin-gonic/gin", "require (\n	// @praxis:dependencies\n	github.com/gin-gonic/gin"]]));
  w("Makefile", `${reference("Makefile")}run: dev\n`);
}
