import { isUtf8 } from "node:buffer";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { MigrationToolInfo } from "../foundation/types";
import { generatorClock, nextMigrationTimestamp } from "../generators/prisma";
import { recordedApiShape } from "../generator/foundation";
import { isProvenanceFile } from "./fingerprints";
import type { Tree, TreeFile } from "./tree";

/*
 * What a Go project calls its own: its module path, and, when it was adopted,
 * the migration tool it had. The Gin template says example.com/<name> and has
 * a migrator with a table of its own. On a live database that table is empty,
 * so that migrator would apply the whole history again. Such a project keeps
 * its tool and its table, and every migration Praxis writes is in the tool's
 * format, dated after the project's last one.
 */

export interface GoShape {
  /** The template's module path, example.com/<name>. */
  template: string;
  /** The project's, from go.mod. */
  module: string;
  tool?: MigrationToolInfo;
  /** File names in the project's db/migrations, for the versions of new ones. */
  migrations: readonly string[];
}

/** The libraries of the two tools, for a project that only used the command line of one. */
export const MIGRATION_TOOLS: Readonly<Record<MigrationToolInfo["name"], { module: string; version: string; go: string }>> = {
  "golang-migrate": { module: "github.com/golang-migrate/migrate/v4", version: "v4.20.1", go: "1.25" },
  goose: { module: "github.com/pressly/goose/v3", version: "v3.30.2", go: "1.26" },
};

/** Undefined when the project has nothing of its own: a generated one. */
export async function goShape(projectRoot: string, name: string): Promise<GoShape | undefined> {
  const template = `example.com/${name}`;
  const module = /^module\s+"?([^\s"]+)/m.exec(await readFile(path.join(projectRoot, "go.mod"), "utf8").catch(() => ""))?.[1] ?? template;
  const { migrationTool: tool } = await recordedApiShape(projectRoot);
  if (module === template && !tool) return undefined;
  const migrations = tool ? await readdir(path.join(projectRoot, "db", "migrations")).catch(() => []) : [];
  return { template, module, ...(tool ? { tool } : {}), migrations };
}

/** Text of the template with the project's module path in its imports. */
export function withGoModule(text: string, go: Pick<GoShape, "template" | "module"> | undefined): string {
  if (!go || go.module === go.template) return text;
  // A module's patch still has the name as a token.
  return text.split("example.com/{{projectName}}").join(go.template).split(go.template).map((part, index, all) => {
    const after = all[index + 1];
    // example.com/shop is not example.com/shop-admin.
    return index === all.length - 1 ? part : part + (after === "" || !/^[\w-]/.test(after) ? go.module : go.template);
  }).join("");
}

/** One of the template's, or one that is in goose's format already: a tree may come here twice, the second time with the project's own migrations known. */
const PRAXIS_MIGRATION = /^db\/migrations\/(\d+)_([a-z0-9_]+)(\.up)?\.sql$/;
/** The name of Praxis's own migration beside a project's: "core" could be one of its names. */
const adoptedName = (name: string) => (name === "core" ? "praxis_core" : name);

/** The version of a migration file, by either tool's naming. */
export const migrationVersionOf = (file: string): string | undefined => /^(\d+)_.+\.sql$/.exec(path.posix.basename(file))?.[1];

/**
 * A version after all of these, the way the project numbers them. One that
 * counts goes on counting, 000007 after 000006: after a date, golang-migrate
 * would skip a colleague's 000007 without a word, and goose would refuse it.
 * Else today's date as Praxis writes it, or one more than the last when that
 * is larger. Both tools order by number.
 */
export function nextVersion(files: readonly string[], now: Date): string {
  const versions = files.map(migrationVersionOf).filter((item): item is string => item !== undefined);
  const last = versions.reduce((most, item) => (BigInt(item) > BigInt(most) ? item : most), "0");
  const following = String(BigInt(last) + BigInt(1));
  if (versions.length > 0 && String(BigInt(last)).length < 8) return following.padStart(last.length, "0");
  const next = nextMigrationTimestamp(versions.map((item) => `${item}_x`), now);
  return BigInt(next) > BigInt(last) ? next : following;
}

/** One goose file from an up and a down script. */
export function gooseMigration(up: string, down: string): string {
  // goose splits a script at its semicolons; a function's body must stay whole.
  const section = (direction: string, sql: string) => (/\$\w*\$/.test(sql) ? `-- +goose ${direction}\n-- +goose StatementBegin\n${sql.trimEnd()}\n-- +goose StatementEnd\n` : `-- +goose ${direction}\n${sql.trimEnd()}\n`);
  return `${section("Up", up)}\n${section("Down", down)}`;
}

/** Some projects apply their whole history again on a database that has it, so Praxis's part must bear that too. */
const repeatable = (sql: string): string => sql.replace(/^(CREATE TABLE|CREATE INDEX) (?!IF )/gm, "$1 IF NOT EXISTS ").replace(/^DROP TABLE (?!IF )/gm, "DROP TABLE IF EXISTS ");

/** What the template says about an API that never migrates as it starts, for one that does. By file. */
const AT_START: Readonly<Record<string, ReadonlyArray<[string, string]>>> = {
  "README.md": [["Migrations are applied only by `cmd/migrate`, never when the API starts.", "The API applies the migrations as it starts, and `cmd/migrate` applies them on their own."]],
  Makefile: [["(the API never migrates at start)", "(the API does the same as it starts)"]],
  "docs/operations.md": [["applies `db/migrations` and exits; the API never migrates at start.", "applies `db/migrations` and exits. The API also applies what is missing as it starts, before it listens."]],
  "cmd/migrate/main.go": [["// and exits. It is the only way migrations run: Compose's one-shot migrate service,\n// the Kubernetes migrate init container and `go run ./cmd/migrate` locally. The API\n// never migrates at start.\n", "// and exits: Compose's one-shot migrate service, the Kubernetes migrate init container\n// and `go run ./cmd/migrate` locally. The API also applies them as it starts.\n"]],
};
const asItStarts = (file: string, text: string): string => (AT_START[file] ?? []).reduce((result, [from, to]) => result.replace(from, () => to), text);

const MIGRATIONS = "db/migrations/";
const tablesIn = (sql: string): string[] => [...sql.replace(/--[^\n]*/g, "").matchAll(/\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?(?:\."?(\w+)"?)?/gi)].map((match) => (match[2] ?? match[1]).toLowerCase());

/**
 * Why the migrations a module brings cannot go beside the adopted project's
 * own: a table of the same name, or a file. Written with IF NOT EXISTS, such
 * a migration would take the project's table for its own, and its way back
 * would drop it. `before` and `after` are the foundation without and with the
 * module.
 */
export async function migrationsTaken(root: string, before: Tree, after: Tree): Promise<string[]> {
  const files = (await readdir(path.join(root, "db", "migrations")).catch(() => [])).filter((file) => file.endsWith(".sql") && !file.endsWith(".down.sql") && !before.has(`${MIGRATIONS}${file}`));
  const own = new Map<string, string>();
  const problems: string[] = [];
  for (const file of files) {
    const text = await readFile(path.join(root, "db", "migrations", file), "utf8");
    const same = after.get(`${MIGRATIONS}${file}`);
    if (same?.contents.toString("utf8") === text) continue;
    if (same) problems.push(`${MIGRATIONS}${file} is the project's own migration, and the module brings one of that name`);
    for (const table of tablesIn(text)) own.set(table, file);
  }
  for (const [file, { contents }] of after) {
    if (before.has(file) || !file.startsWith(MIGRATIONS) || !file.endsWith(".sql") || file.endsWith(".down.sql")) continue;
    for (const table of tablesIn(contents.toString("utf8"))) if (own.has(table)) problems.push(`The project has a table ${table} of its own (${MIGRATIONS}${own.get(table)}), and the module brings one of that name`);
  }
  return [...new Set(problems)];
}

/** The template's files as this project has them. */
export function goTree(tree: Tree, go: GoShape, now: Date = generatorClock()): Tree {
  const adapted: Tree = new Map();
  const names = [...go.migrations];
  for (const [file, value] of tree) {
    if (isProvenanceFile(file) || file.startsWith("docs/decisions/") || !isUtf8(value.contents)) {
      adapted.set(file, value);
      continue;
    }
    const text = value.contents.toString("utf8");
    const own = withGoModule(go.tool?.atStart ? asItStarts(file, text) : text, go);
    const migration = go.tool && PRAXIS_MIGRATION.exec(file);
    if (migration) {
      const name = adoptedName(migration[2]);
      const known = go.migrations.find((item) => new RegExp(`^\\d+_${name}(\\.up)?\\.sql$`).test(item));
      const version = known ? migrationVersionOf(known)! : nextVersion(names, now);
      if (!migration[3]) {
        names.push(`${version}_${name}.sql`);
        adapted.set(`db/migrations/${version}_${name}.sql`, asFile(own, value));
        continue;
      }
      const down = repeatable(tree.get(file.replace(/\.up\.sql$/, ".down.sql"))?.contents.toString("utf8") ?? "");
      const write = (suffix: string, contents: string) => {
        names.push(`${version}_${name}${suffix}`);
        adapted.set(`db/migrations/${version}_${name}${suffix}`, { contents: Buffer.from(contents), executable: false });
      };
      if (go.tool!.name === "goose") write(".sql", gooseMigration(repeatable(own), down));
      else {
        write(".up.sql", repeatable(own));
        write(".down.sql", down);
      }
    } else if (go.tool && /^db\/migrations\/.*\.down\.sql$/.test(file)) {
      // Written with its up script.
    } else if (go.tool && file === "internal/platform/database/migrate.go") adapted.set(file, asFile(migratorSource(go.tool), value));
    else if (go.tool && file === "go.mod") adapted.set(file, asFile(withTool(own, go.tool.name), value));
    else adapted.set(file, own === text ? value : asFile(own, value));
  }
  return adapted;
}

const asFile = (text: string, { executable }: TreeFile): TreeFile => ({ contents: Buffer.from(text), executable });

function withTool(goMod: string, name: MigrationToolInfo["name"]): string {
  const { module, version } = MIGRATION_TOOLS[name];
  const anchor = "\t// @praxis:dependencies\n";
  if (goMod.split(anchor).length !== 2) throw new Error("The Gin template's go.mod no longer has the @praxis:dependencies anchor once.");
  return goMod.includes(`${module} `) ? goMod : goMod.replace(anchor, `${anchor}\t${module} ${version}\n`);
}

/* ---------------------------------------- internal/platform/database/migrate.go */

/** The migrator of an adopted project: the same functions as the template's, over the project's own tool. */
export const migratorSource = (tool: MigrationToolInfo): string => (tool.name === "goose" ? goose(tool.table) : golangMigrate(tool.table));

const goose = (table: string | undefined) => `package database

import (
	"context"
	"fmt"
	"io/fs"
	"log/slog"
	"path"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
	"github.com/pressly/goose/v3"
${table ? "\tgoosedb \"github.com/pressly/goose/v3/database\"\n" : ""}	"github.com/pressly/goose/v3/lock"
)

// Migration is one versioned SQL file.
type Migration struct {
	Version int64
	File    string
}
${table ? `
// migrationsTable is where this project's goose has always recorded what it applied.
const migrationsTable = "${table}"
` : ""}
// provider is goose over the pool: this project used it before it adopted Praxis, so
// ${table ? "migrationsTable" : "goose_db_version"} says what each database has. Two deployments that migrate at once take turns.
func provider(pool *pgxpool.Pool, fsys fs.FS) (*goose.Provider, error) {
	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		return nil, fmt.Errorf("create the migration lock: %w", err)
	}
${table ? `	store, err := goosedb.NewStore(goosedb.DialectPostgres, migrationsTable)
	if err != nil {
		return nil, fmt.Errorf("open the migrations table: %w", err)
	}
	migrations, err := goose.NewProvider("", stdlib.OpenDBFromPool(pool), fsys, goose.WithStore(store), goose.WithSessionLocker(locker))` : `	migrations, err := goose.NewProvider(goose.DialectPostgres, stdlib.OpenDBFromPool(pool), fsys, goose.WithSessionLocker(locker))`}
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	return migrations, nil
}

// Migrate applies every migration in fsys (the embedded db/migrations) that the
// database does not have, in version order, and returns the versions it applied.
func Migrate(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, log *slog.Logger) ([]int64, error) {
	migrations, err := provider(pool, fsys)
	if err != nil {
		return nil, err
	}
	defer func() { _ = migrations.Close() }()
	results, err := migrations.Up(ctx)
	var done []int64
	for _, result := range results {
		log.Info("migration applied", "version", result.Source.Version, "file", path.Base(result.Source.Path))
		done = append(done, result.Source.Version)
	}
	if err != nil {
		return done, fmt.Errorf("apply migrations: %w", err)
	}
	return done, nil
}

// Pending lists the migrations in fsys that the database has not applied.
func Pending(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) ([]Migration, error) {
	migrations, err := provider(pool, fsys)
	if err != nil {
		return nil, err
	}
	defer func() { _ = migrations.Close() }()
	all, err := migrations.Status(ctx)
	if err != nil {
		return nil, fmt.Errorf("read the applied migrations: %w", err)
	}
	var pending []Migration
	for _, item := range all {
		if item.State == goose.StatePending {
			pending = append(pending, Migration{Version: item.Source.Version, File: path.Base(item.Source.Path)})
		}
	}
	return pending, nil
}
`;

const golangMigrate = (table: string | undefined) => {
  // The driver takes schema.table in quotes when it is told so.
  const config = !table ? "&target.Config{}" : table.includes(".") ? "&target.Config{MigrationsTable: migrationsTable, MigrationsTableQuoted: true}" : "&target.Config{MigrationsTable: migrationsTable}";
  return `package database

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"

	"github.com/golang-migrate/migrate/v4"
	target "github.com/golang-migrate/migrate/v4/database/pgx/v5"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/jackc/pgx/v5/stdlib"
)

// Migration is one versioned SQL file.
type Migration struct {
	Version int64
	File    string
}
${table ? `
// migrationsTable is where this project's golang-migrate has always recorded its version.
const migrationsTable = ${JSON.stringify(table.includes(".") ? table.split(".").map((part) => `"${part}"`).join(".") : table)}
` : ""}
// migrator is golang-migrate over the pool: this project used it before it adopted Praxis, so
// ${table ? "migrationsTable" : "schema_migrations"} says what each database has. Two deployments that migrate at once take turns.
func migrator(pool *pgxpool.Pool, fsys fs.FS) (*migrate.Migrate, error) {
	files, err := iofs.New(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	connection, err := target.WithInstance(stdlib.OpenDBFromPool(pool), ${config})
	if err != nil {
		return nil, fmt.Errorf("open the migrations table: %w", err)
	}
	return migrate.NewWithInstance("iofs", files, "pgx5", connection)
}

// list gives the up migrations in fsys after a version, in version order.
func list(fsys fs.FS, after int64) ([]Migration, error) {
	files, err := iofs.New(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	var found []Migration
	version, err := files.First()
	for ; err == nil; version, err = files.Next(version) {
		if int64(version) <= after { // #nosec G115 -- a version is a date or a small number
			continue
		}
		body, name, readErr := files.ReadUp(version)
		if errors.Is(readErr, fs.ErrNotExist) {
			continue
		}
		if readErr != nil {
			return nil, fmt.Errorf("read migrations: %w", readErr)
		}
		_ = body.Close()
		found = append(found, Migration{Version: int64(version), File: fmt.Sprintf("%d_%s", version, name)}) // #nosec G115 -- as above
	}
	if !errors.Is(err, fs.ErrNotExist) {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	return found, nil
}

// applied is the version a database is at; 0 for an empty one.
func applied(migrations *migrate.Migrate) (int64, error) {
	version, dirty, err := migrations.Version()
	if errors.Is(err, migrate.ErrNilVersion) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("read the applied version: %w", err)
	}
	if dirty {
		return 0, fmt.Errorf("migration %d failed half way: correct the database, then force its version with the migrate command", version)
	}
	return int64(version), nil // #nosec G115 -- a version is a date or a small number
}

// Migrate applies every migration in fsys (the embedded db/migrations) that the
// database does not have, in version order, and returns the versions it applied.
func Migrate(_ context.Context, pool *pgxpool.Pool, fsys fs.FS, log *slog.Logger) ([]int64, error) {
	migrations, err := migrator(pool, fsys)
	if err != nil {
		return nil, err
	}
	defer func() { _, _ = migrations.Close() }()
	before, err := applied(migrations)
	if err != nil {
		return nil, err
	}
	pending, err := list(fsys, before)
	if err != nil {
		return nil, err
	}
	if err := migrations.Up(); err != nil && !errors.Is(err, migrate.ErrNoChange) {
		return nil, fmt.Errorf("apply migrations: %w", err)
	}
	var done []int64
	for _, migration := range pending {
		log.Info("migration applied", "version", migration.Version, "file", migration.File)
		done = append(done, migration.Version)
	}
	return done, nil
}

// Pending lists the migrations in fsys that the database has not applied.
func Pending(_ context.Context, pool *pgxpool.Pool, fsys fs.FS) ([]Migration, error) {
	migrations, err := migrator(pool, fsys)
	if err != nil {
		return nil, err
	}
	defer func() { _, _ = migrations.Close() }()
	before, err := applied(migrations)
	if err != nil {
		return nil, err
	}
	return list(fsys, before)
}
`;
};
