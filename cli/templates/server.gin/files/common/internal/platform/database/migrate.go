package database

import (
	"context"
	"fmt"
	"io/fs"
	"log/slog"
	"path"
	"regexp"
	"sort"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// migrationFile is <version>_<name>.up.sql, the golang-migrate naming; the
// matching .down.sql files are for rolling back by hand and are never applied.
var migrationFile = regexp.MustCompile(`^(\d+)_([a-z0-9_]+)\.up\.sql$`)

// Migration is one versioned SQL file.
type Migration struct {
	Version int64
	Name    string
	File    string
}

// Migrations lists the up migrations in fsys (the embedded db/migrations), in version order.
func Migrations(fsys fs.FS) ([]Migration, error) {
	entries, err := fs.ReadDir(fsys, ".")
	if err != nil {
		return nil, fmt.Errorf("read migrations: %w", err)
	}
	var migrations []Migration
	seen := map[int64]string{}
	for _, entry := range entries {
		match := migrationFile.FindStringSubmatch(entry.Name())
		if entry.IsDir() || match == nil {
			continue
		}
		version, err := strconv.ParseInt(match[1], 10, 64)
		if err != nil {
			return nil, fmt.Errorf("migration %s: %w", entry.Name(), err)
		}
		if other, duplicate := seen[version]; duplicate {
			return nil, fmt.Errorf("migrations %s and %s share version %d", other, entry.Name(), version)
		}
		seen[version] = entry.Name()
		migrations = append(migrations, Migration{Version: version, Name: match[2], File: entry.Name()})
	}
	sort.Slice(migrations, func(i, j int) bool { return migrations[i].Version < migrations[j].Version })
	return migrations, nil
}

// migrationLock serialises migrators: two deployments migrating at once take turns.
const migrationLock = "praxis:migrations"

// Migrate applies every migration in fsys that schema_versions does not list, each
// in its own transaction, in version order, while holding an advisory lock. It
// returns the versions it applied. It is run by cmd/migrate (Compose's one-shot
// migrate service, the Kubernetes migrate init container), never by the API.
func Migrate(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS, log *slog.Logger) ([]int64, error) {
	migrations, err := Migrations(fsys)
	if err != nil {
		return nil, err
	}
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return nil, fmt.Errorf("connect: %w", err)
	}
	defer conn.Release()
	if _, err := conn.Exec(ctx, "SELECT pg_advisory_lock(hashtextextended($1, 0))", migrationLock); err != nil {
		return nil, fmt.Errorf("take the migration lock: %w", err)
	}
	defer func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), "SELECT pg_advisory_unlock(hashtextextended($1, 0))", migrationLock)
	}()
	if _, err := conn.Exec(ctx, `CREATE TABLE IF NOT EXISTS schema_versions (
		version bigint PRIMARY KEY,
		name text NOT NULL,
		applied_at timestamptz NOT NULL DEFAULT now()
	)`); err != nil {
		return nil, fmt.Errorf("create schema_versions: %w", err)
	}
	applied := map[int64]bool{}
	rows, err := conn.Query(ctx, "SELECT version FROM schema_versions")
	if err != nil {
		return nil, fmt.Errorf("read schema_versions: %w", err)
	}
	versions, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("read schema_versions: %w", err)
	}
	for _, version := range versions {
		applied[version] = true
	}
	var done []int64
	for _, migration := range migrations {
		if applied[migration.Version] {
			continue
		}
		sql, err := fs.ReadFile(fsys, path.Clean(migration.File))
		if err != nil {
			return done, fmt.Errorf("read %s: %w", migration.File, err)
		}
		if err := apply(ctx, conn.Conn(), migration, string(sql)); err != nil {
			return done, err
		}
		log.Info("migration applied", "version", migration.Version, "name", migration.Name)
		done = append(done, migration.Version)
	}
	return done, nil
}

func apply(ctx context.Context, conn *pgx.Conn, migration Migration, sql string) error {
	tx, err := conn.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin %s: %w", migration.File, err)
	}
	defer func() { _ = tx.Rollback(context.WithoutCancel(ctx)) }()
	// No arguments: pgx sends the file with the simple protocol, so it may hold several statements.
	if _, err := tx.Exec(ctx, sql); err != nil {
		return fmt.Errorf("apply %s: %w", migration.File, err)
	}
	if _, err := tx.Exec(ctx, "INSERT INTO schema_versions (version, name) VALUES ($1, $2)", migration.Version, migration.Name); err != nil {
		return fmt.Errorf("record %s: %w", migration.File, err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit %s: %w", migration.File, err)
	}
	return nil
}

// Pending lists the migrations in fsys that the database has not applied.
func Pending(ctx context.Context, pool *pgxpool.Pool, fsys fs.FS) ([]Migration, error) {
	migrations, err := Migrations(fsys)
	if err != nil {
		return nil, err
	}
	var exists bool
	if err := pool.QueryRow(ctx, "SELECT to_regclass('schema_versions') IS NOT NULL").Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return migrations, nil
	}
	rows, err := pool.Query(ctx, "SELECT version FROM schema_versions")
	if err != nil {
		return nil, err
	}
	versions, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, err
	}
	applied := map[int64]bool{}
	for _, version := range versions {
		applied[version] = true
	}
	var pending []Migration
	for _, migration := range migrations {
		if !applied[migration.Version] {
			pending = append(pending, migration)
		}
	}
	return pending, nil
}
