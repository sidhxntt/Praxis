// Package idempotency is the PostgreSQL-backed store behind the Idempotency-Key
// middleware (internal/http). Claiming a key is a single INSERT ... ON CONFLICT, so
// two concurrent requests with the same key cannot both run: the second sees
// InProgress until the first completes, then replays its response.
package idempotency

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Outcome is what Begin found.
type Outcome int

const (
	// Started: this request holds the key and runs.
	Started Outcome = iota
	// Replay: an earlier request with the same key and fingerprint finished; Response holds it.
	Replay
	// Mismatch: the key was used for a different request.
	Mismatch
	// InProgress: an earlier request with this key is still running.
	InProgress
)

// Response is a stored answer.
type Response struct {
	Status      int
	Body        []byte
	ContentType string
}

// Claim identifies one request's use of a key.
type Claim struct {
	// Scope is whose key it is: the authenticated principal, the credentials, or "anonymous".
	Scope string
	Key   string
	// Fingerprint is SHA-256 of the method, path and body; a reused key with another is refused.
	Fingerprint string
}

// Store is what the middleware needs; *Postgres implements it, tests use a fake.
type Store interface {
	Begin(ctx context.Context, claim Claim, ttl, lock time.Duration) (Outcome, Response, error)
	Complete(ctx context.Context, claim Claim, response Response) error
	Release(ctx context.Context, claim Claim) error
}

// Postgres stores keys in the idempotency_keys table (db/migrations/000001_core.up.sql).
type Postgres struct {
	pool *pgxpool.Pool
}

// NewPostgres returns the store over pool.
func NewPostgres(pool *pgxpool.Pool) *Postgres { return &Postgres{pool: pool} }

// Begin claims the key for this request, or reports what an earlier request with the
// same key did. An expired record, or an unfinished one whose lock has passed with
// the same fingerprint, is taken over.
func (p *Postgres) Begin(ctx context.Context, claim Claim, ttl, lock time.Duration) (Outcome, Response, error) {
	// Retried when a conflicting row disappears between the two statements (it expired and was purged).
	for attempt := 0; attempt < 3; attempt++ {
		var claimed int
		err := p.pool.QueryRow(ctx, `
			INSERT INTO idempotency_keys (scope, key, fingerprint, status, created_at, locked_until, expires_at)
			VALUES ($1, $2, $3, 'in_progress', now(), now() + make_interval(secs => $4), now() + make_interval(secs => $5))
			ON CONFLICT (scope, key) DO UPDATE SET
				fingerprint = EXCLUDED.fingerprint,
				status = 'in_progress',
				response_status = NULL,
				response_body = NULL,
				response_content_type = NULL,
				created_at = EXCLUDED.created_at,
				locked_until = EXCLUDED.locked_until,
				expires_at = EXCLUDED.expires_at
			WHERE idempotency_keys.expires_at <= now()
			   OR (idempotency_keys.status = 'in_progress'
			       AND idempotency_keys.locked_until <= now()
			       AND idempotency_keys.fingerprint = EXCLUDED.fingerprint)
			RETURNING 1`,
			claim.Scope, claim.Key, claim.Fingerprint, lock.Seconds(), ttl.Seconds()).Scan(&claimed)
		if err == nil {
			return Started, Response{}, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, Response{}, fmt.Errorf("claim the idempotency key: %w", err)
		}
		var (
			fingerprint, status string
			responseStatus      *int
			body                []byte
			contentType         *string
		)
		err = p.pool.QueryRow(ctx, `
			SELECT fingerprint, status, response_status, response_body, response_content_type
			FROM idempotency_keys WHERE scope = $1 AND key = $2 AND expires_at > now()`,
			claim.Scope, claim.Key).Scan(&fingerprint, &status, &responseStatus, &body, &contentType)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return 0, Response{}, fmt.Errorf("read the idempotency key: %w", err)
		}
		if fingerprint != claim.Fingerprint {
			return Mismatch, Response{}, nil
		}
		if status != "completed" || responseStatus == nil {
			return InProgress, Response{}, nil
		}
		response := Response{Status: *responseStatus, Body: body}
		if contentType != nil {
			response.ContentType = *contentType
		}
		return Replay, response, nil
	}
	return InProgress, Response{}, nil
}

// Complete stores the response of a request Begin started.
func (p *Postgres) Complete(ctx context.Context, claim Claim, response Response) error {
	var contentType *string
	if response.ContentType != "" {
		contentType = &response.ContentType
	}
	_, err := p.pool.Exec(ctx, `
		UPDATE idempotency_keys
		SET status = 'completed', response_status = $4, response_body = $5, response_content_type = $6, locked_until = NULL
		WHERE scope = $1 AND key = $2 AND fingerprint = $3 AND status = 'in_progress'`,
		claim.Scope, claim.Key, claim.Fingerprint, response.Status, response.Body, contentType)
	return err
}

// Release frees a started key without a response (the request failed with a 5xx),
// so a retry runs again.
func (p *Postgres) Release(ctx context.Context, claim Claim) error {
	_, err := p.pool.Exec(ctx, `
		DELETE FROM idempotency_keys
		WHERE scope = $1 AND key = $2 AND fingerprint = $3 AND status = 'in_progress'`,
		claim.Scope, claim.Key, claim.Fingerprint)
	return err
}

// PurgeExpired deletes expired records and returns how many.
func (p *Postgres) PurgeExpired(ctx context.Context) (int64, error) {
	tag, err := p.pool.Exec(ctx, "DELETE FROM idempotency_keys WHERE expires_at <= now()")
	if err != nil {
		return 0, err
	}
	return tag.RowsAffected(), nil
}

// Purger deletes expired records every interval while the API runs. Purging is
// idempotent, so every instance may run it.
type Purger struct {
	store    *Postgres
	log      *slog.Logger
	interval time.Duration
	cancel   context.CancelFunc
	done     chan struct{}
}

// NewPurger returns the lifecycle component.
func NewPurger(store *Postgres, log *slog.Logger, interval time.Duration) *Purger {
	return &Purger{store: store, log: log, interval: interval}
}

// Name implements lifecycle.Component.
func (p *Purger) Name() string { return "idempotency-purger" }

// Start begins the loop, which runs until Stop.
func (p *Purger) Start(ctx context.Context) error {
	loop, cancel := context.WithCancel(context.WithoutCancel(ctx))
	p.cancel, p.done = cancel, make(chan struct{})
	go func() {
		defer close(p.done)
		ticker := time.NewTicker(p.interval)
		defer ticker.Stop()
		for {
			select {
			case <-loop.Done():
				return
			case <-ticker.C:
				purge, cancelPurge := context.WithTimeout(loop, time.Minute)
				count, err := p.store.PurgeExpired(purge)
				cancelPurge()
				if err != nil {
					p.log.Warn("could not delete expired idempotency keys", "error", err)
				} else if count > 0 {
					p.log.Info("expired idempotency keys deleted", "count", count)
				}
			}
		}
	}()
	return nil
}

// Stop ends the loop.
func (p *Purger) Stop(ctx context.Context) error {
	if p.cancel == nil {
		return nil
	}
	p.cancel()
	select {
	case <-p.done:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}
