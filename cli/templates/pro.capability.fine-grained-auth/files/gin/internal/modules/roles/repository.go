package roles

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// repository is the data access of user_roles (db/migrations/000003_roles.up.sql).
type repository struct {
	db *pgxpool.Pool
}

// NewRepository returns the module's data access.
func NewRepository(db *pgxpool.Pool) Store { return repository{db: db} }

func (r repository) RolesOf(ctx context.Context, userID string) ([]string, error) {
	rows, err := r.db.Query(ctx, "SELECT role FROM user_roles WHERE user_id::text = $1", userID)
	if err != nil {
		return nil, err
	}
	roles, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if roles == nil {
		roles = []string{}
	}
	return roles, err
}

// Grant reports false when the user does not exist.
func (r repository) Grant(ctx context.Context, userID, role string) (bool, error) {
	_, err := r.db.Exec(ctx, `
		INSERT INTO user_roles (user_id, role) SELECT id, $2 FROM users WHERE id::text = $1
		ON CONFLICT (user_id, role) DO NOTHING`, userID, role)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "22P02" { // not a UUID
			return false, nil
		}
		return false, err
	}
	var exists bool
	err = r.db.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM users WHERE id::text = $1)", userID).Scan(&exists)
	return exists, err
}

func (r repository) Revoke(ctx context.Context, userID, role string) error {
	_, err := r.db.Exec(ctx, "DELETE FROM user_roles WHERE user_id::text = $1 AND role = $2", userID, role)
	return err
}
