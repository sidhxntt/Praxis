// Command migrate applies the migrations in db/migrations (embedded at build time)
// and exits. It is the only way migrations run: Compose's one-shot migrate service,
// the Kubernetes migrate init container and `go run ./cmd/migrate` locally. The API
// never migrates at start.
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"example.com/{{projectName}}/db"
	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/platform/database"
	"example.com/{{projectName}}/internal/platform/logger"
)

func main() {
	os.Exit(run())
}

func run() int {
	cfg, level, err := config.LoadDatabase(os.Getenv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	// A migration may run longer than a request; DATABASE_STATEMENT_TIMEOUT_MS bounds the API only.
	cfg.StatementTimeout = 0
	log := logger.New(os.Stdout, level, "{{projectName}}-migrate")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	store, err := database.New(cfg)
	if err != nil {
		log.Error("migrations failed", "error", err)
		return 1
	}
	if err := store.Start(ctx); err != nil {
		log.Error("migrations failed", "error", err)
		return 1
	}
	defer func() { _ = store.Stop(ctx) }()
	applied, err := database.Migrate(ctx, store.Pool(), db.Migrations(), log)
	if err != nil {
		log.Error("migrations failed", "error", err)
		return 1
	}
	log.Info("migrations up to date", "applied", len(applied))
	return 0
}
