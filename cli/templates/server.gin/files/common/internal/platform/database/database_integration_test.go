//go:build integration

package database_test

import (
	"context"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"example.com/{{projectName}}/db"
	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/platform/database"
)

// open connects to DATABASE_URL and applies the migrations. Integration tests fail
// loudly without a database rather than skipping (praxiflow verify and CI provide one).
func open(t *testing.T) *database.Database {
	t.Helper()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Fatal("DATABASE_URL is not set: integration tests need PostgreSQL (praxiflow verify and CI start one)")
	}
	store, err := database.New(config.Database{URL: url, PoolMax: 5, StatementTimeout: 5 * time.Second, ConnectTimeout: 5 * time.Second})
	require.NoError(t, err)
	ctx := context.Background()
	require.NoError(t, store.Start(ctx))
	t.Cleanup(func() { _ = store.Stop(ctx) })
	_, err = database.Migrate(ctx, store.Pool(), db.Migrations(), slog.New(slog.NewJSONHandler(io.Discard, nil)))
	require.NoError(t, err)
	return store
}

func TestMigrationsApplyOnceAndLeaveNothingPending(t *testing.T) {
	store := open(t)
	ctx := context.Background()
	again, err := database.Migrate(ctx, store.Pool(), db.Migrations(), slog.New(slog.NewJSONHandler(io.Discard, nil)))
	require.NoError(t, err)
	require.Empty(t, again, "a second run applied migrations again")
	pending, err := database.Pending(ctx, store.Pool(), db.Migrations())
	require.NoError(t, err)
	require.Empty(t, pending)
	require.NoError(t, store.Check(ctx))
}

func TestStatementTimeoutBoundsQueries(t *testing.T) {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Fatal("DATABASE_URL is not set")
	}
	store, err := database.New(config.Database{URL: url, PoolMax: 1, StatementTimeout: 100 * time.Millisecond, ConnectTimeout: 5 * time.Second})
	require.NoError(t, err)
	ctx := context.Background()
	require.NoError(t, store.Start(ctx))
	defer func() { _ = store.Stop(ctx) }()
	_, err = store.Pool().Exec(ctx, "SELECT pg_sleep(1)")
	require.ErrorContains(t, err, "statement timeout")
}
