//go:build integration

package idempotency_test

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/stretchr/testify/require"

	"example.com/{{projectName}}/db"
	"example.com/{{projectName}}/internal/platform/database"
	"example.com/{{projectName}}/internal/platform/idempotency"
	"example.com/{{projectName}}/internal/platform/locks"
)

func pool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Fatal("DATABASE_URL is not set: integration tests need PostgreSQL (praxiflow verify and CI start one)")
	}
	ctx := context.Background()
	p, err := pgxpool.New(ctx, url)
	require.NoError(t, err)
	t.Cleanup(p.Close)
	_, err = database.Migrate(ctx, p, db.Migrations(), slog.New(slog.NewJSONHandler(io.Discard, nil)))
	require.NoError(t, err)
	return p
}

func TestPostgresStore(t *testing.T) {
	store := idempotency.NewPostgres(pool(t))
	ctx := context.Background()
	claim := idempotency.Claim{Scope: "anonymous", Key: fmt.Sprintf("it-%d", time.Now().UnixNano()), Fingerprint: "one"}

	outcome, _, err := store.Begin(ctx, claim, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Started, outcome)

	outcome, _, err = store.Begin(ctx, claim, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.InProgress, outcome)

	other := claim
	other.Fingerprint = "two"
	outcome, _, err = store.Begin(ctx, other, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Mismatch, outcome)

	require.NoError(t, store.Complete(ctx, claim, idempotency.Response{Status: 201, Body: []byte(`{"ok":true}`), ContentType: "application/json; charset=utf-8"}))
	outcome, response, err := store.Begin(ctx, claim, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Replay, outcome)
	require.Equal(t, 201, response.Status)
	require.JSONEq(t, `{"ok":true}`, string(response.Body))
	require.Equal(t, "application/json; charset=utf-8", response.ContentType)
}

func TestReleasedAndExpiredKeysRunAgain(t *testing.T) {
	store := idempotency.NewPostgres(pool(t))
	ctx := context.Background()
	claim := idempotency.Claim{Scope: "anonymous", Key: fmt.Sprintf("it-release-%d", time.Now().UnixNano()), Fingerprint: "one"}
	outcome, _, err := store.Begin(ctx, claim, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Started, outcome)
	require.NoError(t, store.Release(ctx, claim))
	outcome, _, err = store.Begin(ctx, claim, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Started, outcome, "a released key was not claimable")

	expiring := idempotency.Claim{Scope: "anonymous", Key: fmt.Sprintf("it-expire-%d", time.Now().UnixNano()), Fingerprint: "one"}
	_, _, err = store.Begin(ctx, expiring, time.Millisecond, time.Millisecond)
	require.NoError(t, err)
	time.Sleep(20 * time.Millisecond)
	expiring.Fingerprint = "two"
	outcome, _, err = store.Begin(ctx, expiring, time.Hour, time.Minute)
	require.NoError(t, err)
	require.Equal(t, idempotency.Started, outcome, "an expired key was not reusable")
	purged, err := store.PurgeExpired(ctx)
	require.NoError(t, err)
	require.GreaterOrEqual(t, purged, int64(0))
}

func TestAdvisoryLocksExcludeEachOther(t *testing.T) {
	p := pool(t)
	held := locks.New(p)
	ctx := context.Background()
	name := fmt.Sprintf("it:lock:%d", time.Now().UnixNano())
	inside := make(chan struct{})
	release := make(chan struct{})
	done := make(chan error, 1)
	go func() {
		_, err := held.TryWithLock(ctx, name, func(context.Context, pgx.Tx) error {
			close(inside)
			<-release
			return nil
		})
		done <- err
	}()
	<-inside
	acquired, err := locks.New(p).TryWithLock(ctx, name, func(context.Context, pgx.Tx) error { return nil })
	require.NoError(t, err)
	require.False(t, acquired, "a second holder took a held lock")
	err = locks.New(p).WithLock(ctx, name, 50*time.Millisecond, func(context.Context, pgx.Tx) error { return nil })
	require.ErrorIs(t, err, locks.ErrTimeout)
	close(release)
	require.NoError(t, <-done)
	acquired, err = locks.New(p).TryWithLock(ctx, name, func(context.Context, pgx.Tx) error { return nil })
	require.NoError(t, err)
	require.True(t, acquired, "the lock was not released with its transaction")
}
