// Command seed writes the seed data and exits (seed-data). It is idempotent: a second
// run changes nothing it already wrote. Compose runs it as `docker compose run --rm seed`,
// Kubernetes as the seed Job, and locally `go run ./cmd/seed` after `go run ./cmd/migrate`.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/platform/database"
	"example.com/{{projectName}}/internal/platform/logger"
	// @praxis:imports
)

func main() {
	os.Exit(run())
}

func run() int {
	seed, cfg, err := config.LoadSeed(os.Getenv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	log := logger.New(os.Stdout, slog.LevelInfo, "{{projectName}}-seed")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	store, err := database.New(cfg)
	if err != nil {
		log.Error("seed failed", "error", err)
		return 1
	}
	if err := store.Start(ctx); err != nil {
		log.Error("seed failed", "error", err)
		return 1
	}
	defer func() { _ = store.Stop(ctx) }()
	err = pgx.BeginFunc(ctx, store.Pool(), func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO service_metadata (key, value) VALUES ('seed', $1)
			ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
			WHERE service_metadata.value IS DISTINCT FROM EXCLUDED.value`, seed.MetadataValue)
		if err != nil {
			return err
		}
		// @praxis:seed
		return nil
	})
	if err != nil {
		log.Error("seed failed", "error", err)
		return 1
	}
	log.Info("seed data applied")
	return 0
}
