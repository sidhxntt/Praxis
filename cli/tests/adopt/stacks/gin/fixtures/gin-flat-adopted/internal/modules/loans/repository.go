package loans

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type repository struct{ pool *pgxpool.Pool }

// NewRepository returns the module's data access.
func NewRepository(pool *pgxpool.Pool) Store { return repository{pool: pool} }

const loanColumns = `id::text, tool_id::text, member_id::text, due_at, returned_at, late_fee, created_at`

func scanLoan(row pgx.Row) (Loan, error) {
	var l Loan
	err := row.Scan(&l.ID, &l.ToolID, &l.MemberID, &l.DueAt, &l.ReturnedAt, &l.LateFee, &l.CreatedAt)
	return l, err
}

func (r repository) Open(ctx context.Context, member string) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `SELECT count(*) FROM loans WHERE member_id = $1::uuid AND returned_at IS NULL`, member).Scan(&count)
	return count, err
}

func (r repository) Add(ctx context.Context, tool, member string, due time.Time) (Loan, error) {
	return scanLoan(r.pool.QueryRow(ctx, `INSERT INTO loans (tool_id, member_id, due_at) VALUES ($1::uuid, $2::uuid, $3) RETURNING `+loanColumns, tool, member, due))
}

// List gives a member's loans, or everybody's without one.
func (r repository) List(ctx context.Context, member string) ([]Loan, error) {
	rows, err := r.pool.Query(ctx, `SELECT `+loanColumns+` FROM loans WHERE $1 = '' OR member_id::text = $1 ORDER BY created_at DESC`, member)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Loan, error) { return scanLoan(row) })
}

func (r repository) Get(ctx context.Context, id string) (Loan, error) {
	return scanLoan(r.pool.QueryRow(ctx, `SELECT `+loanColumns+` FROM loans WHERE id::text = $1`, id))
}

func (r repository) End(ctx context.Context, id string, at time.Time, fee int) error {
	_, err := r.pool.Exec(ctx, `UPDATE loans SET returned_at = $2, late_fee = $3 WHERE id::text = $1`, id, at, fee)
	return err
}
