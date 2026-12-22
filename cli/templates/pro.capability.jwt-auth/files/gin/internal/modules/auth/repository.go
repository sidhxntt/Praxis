package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// user is an account row.
type user struct {
	ID           string
	Email        string
	PasswordHash string
}

// repository is the data access of the users and revoked_jwt tables (db/migrations/000002_auth.up.sql).
type repository struct {
	db *pgxpool.Pool
}

// NewRepository returns the module's data access.
func NewRepository(db *pgxpool.Pool) Store { return repository{db: db} }

func (r repository) CreateUser(ctx context.Context, email, passwordHash string) (user, bool, error) {
	var created user
	err := r.db.QueryRow(ctx, `
		INSERT INTO users (email, password_hash) VALUES ($1, $2)
		ON CONFLICT (email) DO NOTHING
		RETURNING id::text, email, password_hash`, email, passwordHash).Scan(&created.ID, &created.Email, &created.PasswordHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return user{}, false, nil
	}
	return created, err == nil, err
}

func (r repository) UserByEmail(ctx context.Context, email string) (user, bool, error) {
	return r.one(ctx, "SELECT id::text, email, password_hash FROM users WHERE email = $1", email)
}

func (r repository) UserByID(ctx context.Context, id string) (user, bool, error) {
	return r.one(ctx, "SELECT id::text, email, password_hash FROM users WHERE id::text = $1", id)
}

func (r repository) one(ctx context.Context, query string, argument string) (user, bool, error) {
	var found user
	err := r.db.QueryRow(ctx, query, argument).Scan(&found.ID, &found.Email, &found.PasswordHash)
	if errors.Is(err, pgx.ErrNoRows) {
		return user{}, false, nil
	}
	return found, err == nil, err
}

// Revoke records a token ID and reports whether this call revoked it first: of two
// concurrent refreshes with the same token, exactly one wins.
func (r repository) Revoke(ctx context.Context, tokenID string, expiresAt time.Time) (bool, error) {
	tag, err := r.db.Exec(ctx, `
		INSERT INTO revoked_jwt (jti, expires_at) VALUES ($1, $2)
		ON CONFLICT (jti) DO NOTHING`, tokenID, expiresAt)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

func (r repository) Revoked(ctx context.Context, tokenID string) (bool, error) {
	var revoked bool
	err := r.db.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM revoked_jwt WHERE jti = $1)", tokenID).Scan(&revoked)
	return revoked, err
}

// SeedAccount creates an account once, inside the seed's transaction (cmd/seed).
func SeedAccount(ctx context.Context, tx pgx.Tx, email, password string) error {
	hash, err := hashPassword(password, BcryptCost)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO users (email, password_hash) VALUES ($1, $2)
		ON CONFLICT (email) DO NOTHING`, normalise(email), hash)
	return err
}
