// Package locks holds PostgreSQL advisory locks for jobs and critical sections.
// A lock is taken with pg_(try_)advisory_xact_lock inside a transaction and released
// when that transaction ends, so a crashed holder never leaves it behind. Names are
// hashed to the 64-bit key with hashtextextended: pick distinctive names
// ("jobs:send-digest").
package locks

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrTimeout is returned by WithLock when another holder kept the lock past the wait.
var ErrTimeout = errors.New("could not acquire the lock in time")

// Work runs inside the locked transaction; queries through tx run in the locked section.
type Work func(ctx context.Context, tx pgx.Tx) error

// Locks takes advisory locks on one pool.
type Locks struct {
	pool *pgxpool.Pool
}

// New returns locks over pool.
func New(pool *pgxpool.Pool) *Locks { return &Locks{pool: pool} }

// TryWithLock runs work while holding the named lock, or returns false at once when
// another process holds it. Use it for jobs only one instance should run.
func (l *Locks) TryWithLock(ctx context.Context, name string, work Work) (bool, error) {
	acquired := false
	err := pgx.BeginFunc(ctx, l.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0))", name).Scan(&acquired); err != nil {
			return fmt.Errorf("try lock %q: %w", name, err)
		}
		if !acquired {
			return nil
		}
		return work(ctx, tx)
	})
	return acquired, err
}

// WithLock waits up to wait for the named lock, then runs work holding it; it
// returns ErrTimeout when the lock stayed taken.
func (l *Locks) WithLock(ctx context.Context, name string, wait time.Duration, work Work) error {
	err := pgx.BeginFunc(ctx, l.pool, func(tx pgx.Tx) error {
		// lock_timeout bounds the wait; set_config(..., true) scopes it to this transaction.
		if _, err := tx.Exec(ctx, "SELECT set_config('lock_timeout', $1, true)", fmt.Sprintf("%dms", wait.Milliseconds())); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", name); err != nil {
			return err
		}
		return work(ctx, tx)
	})
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "55P03" { // lock_not_available
		return fmt.Errorf("lock %q: %w", name, ErrTimeout)
	}
	return err
}
