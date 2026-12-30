package tools

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errNotFound = errors.New("not found")

type repository struct{ pool *pgxpool.Pool }

// NewRepository returns the module's data access.
func NewRepository(pool *pgxpool.Pool) Store { return repository{pool: pool} }

const toolColumns = `t.id::text, t.title, t.daily_fee, EXISTS (SELECT 1 FROM loans l WHERE l.tool_id = t.id AND l.returned_at IS NULL), t.created_at`

func scanTool(row pgx.Row) (Tool, error) {
	var t Tool
	err := row.Scan(&t.ID, &t.Title, &t.DailyFee, &t.Lent, &t.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, errNotFound
	}
	return t, err
}

func (r repository) List(ctx context.Context, limit int) ([]Tool, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+toolColumns+` FROM tools t ORDER BY t.created_at DESC, t.id LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Tool, error) { return scanTool(row) })
}

func (r repository) Get(ctx context.Context, id string) (Tool, error) {
	return scanTool(r.pool.QueryRow(ctx, `SELECT `+toolColumns+` FROM tools t WHERE t.id::text = $1`, id))
}

func (r repository) Add(ctx context.Context, title string, fee int) (Tool, error) {
	return scanTool(r.pool.QueryRow(ctx, `INSERT INTO tools AS t (title, daily_fee) VALUES ($1, $2) RETURNING `+toolColumns, title, fee))
}
