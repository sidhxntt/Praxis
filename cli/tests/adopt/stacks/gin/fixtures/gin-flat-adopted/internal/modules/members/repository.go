package members

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errTaken = errors.New("taken")

type repository struct{ pool *pgxpool.Pool }

// NewRepository returns the module's data access.
func NewRepository(pool *pgxpool.Pool) Store { return repository{pool: pool} }

func (r repository) Add(ctx context.Context, name, pin, role string) (Member, error) {
	var m Member
	err := r.pool.QueryRow(ctx, `INSERT INTO members (name, pin_hash, role) VALUES ($1, $2, $3) RETURNING id::text, name, role`, name, pin, role).Scan(&m.ID, &m.Name, &m.Role)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return m, errTaken
	}
	return m, err
}

func (r repository) ByPin(ctx context.Context, name, pin string) (Member, error) {
	var m Member
	err := r.pool.QueryRow(ctx, `SELECT id::text, name, role FROM members WHERE name = $1 AND pin_hash = $2`, name, pin).Scan(&m.ID, &m.Name, &m.Role)
	return m, err
}

func (r repository) AddSession(ctx context.Context, token, member string) error {
	_, err := r.pool.Exec(ctx, `INSERT INTO sessions (token_hash, member_id, expires_at) VALUES ($1, $2::uuid, now() + interval '30 days')`, token, member)
	return err
}

func (r repository) BySession(ctx context.Context, token string) (Member, error) {
	var m Member
	err := r.pool.QueryRow(ctx, `SELECT m.id::text, m.name, m.role FROM sessions s
		JOIN members m ON m.id = s.member_id
		WHERE s.token_hash = $1 AND s.expires_at > now()`, token).Scan(&m.ID, &m.Name, &m.Role)
	return m, err
}
