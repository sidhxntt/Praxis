// Package database is the PostgreSQL adapter: a pgx connection pool with a
// statement timeout, started and stopped by the lifecycle, and the migrator
// cmd/migrate runs. Only repositories and other platform adapters use it.
package database

import (
	"context"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5/pgxpool"

	"example.com/{{projectName}}/internal/config"
)

// Database owns the pool. New does no I/O; Start verifies the connection.
type Database struct {
	pool *pgxpool.Pool
	cfg  config.Database
}

// New builds the pool from the typed config without connecting.
func New(cfg config.Database) (*Database, error) {
	poolConfig, err := pgxpool.ParseConfig(cfg.URL)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	poolConfig.MaxConns = cfg.PoolMax
	poolConfig.ConnConfig.ConnectTimeout = cfg.ConnectTimeout
	if poolConfig.ConnConfig.RuntimeParams == nil {
		poolConfig.ConnConfig.RuntimeParams = map[string]string{}
	}
	// Bounds every statement on every pooled connection; 0 disables the bound.
	poolConfig.ConnConfig.RuntimeParams["statement_timeout"] = strconv.FormatInt(cfg.StatementTimeout.Milliseconds(), 10)
	pool, err := pgxpool.NewWithConfig(context.Background(), poolConfig)
	if err != nil {
		return nil, fmt.Errorf("create the database pool: %w", err)
	}
	return &Database{pool: pool, cfg: cfg}, nil
}

// Pool is the connection pool repositories query through.
func (d *Database) Pool() *pgxpool.Pool { return d.pool }

// Name implements lifecycle.Component.
func (d *Database) Name() string { return "database" }

// Start verifies that PostgreSQL answers.
func (d *Database) Start(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, d.cfg.ConnectTimeout)
	defer cancel()
	if err := d.pool.Ping(ctx); err != nil {
		return fmt.Errorf("connect to PostgreSQL: %w", err)
	}
	return nil
}

// Stop closes every connection.
func (d *Database) Stop(context.Context) error {
	d.pool.Close()
	return nil
}

// Check is the readiness check: one round trip.
func (d *Database) Check(ctx context.Context) error {
	return d.pool.Ping(ctx)
}
