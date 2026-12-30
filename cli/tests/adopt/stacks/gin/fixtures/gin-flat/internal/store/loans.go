package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

type Loan struct {
	ID         string     `json:"id"`
	ToolID     string     `json:"toolId"`
	MemberID   string     `json:"memberId"`
	DueAt      time.Time  `json:"dueAt"`
	ReturnedAt *time.Time `json:"returnedAt"`
	LateFee    int        `json:"lateFee"`
	CreatedAt  time.Time  `json:"createdAt"`
}

const loanColumns = `id::text, tool_id::text, member_id::text, due_at, returned_at, late_fee, created_at`

func scanLoan(row pgx.Row) (Loan, error) {
	var l Loan
	err := row.Scan(&l.ID, &l.ToolID, &l.MemberID, &l.DueAt, &l.ReturnedAt, &l.LateFee, &l.CreatedAt)
	return l, err
}

func (s *Store) OpenLoans(ctx context.Context, member string) (int, error) {
	var count int
	err := s.pool.QueryRow(ctx, `SELECT count(*) FROM loans WHERE member_id = $1::uuid AND returned_at IS NULL`, member).Scan(&count)
	return count, err
}

func (s *Store) AddLoan(ctx context.Context, tool, member string, due time.Time) (Loan, error) {
	return scanLoan(s.pool.QueryRow(ctx, `INSERT INTO loans (tool_id, member_id, due_at) VALUES ($1::uuid, $2::uuid, $3) RETURNING `+loanColumns, tool, member, due))
}

// Loans gives a member's loans, or everybody's without one.
func (s *Store) Loans(ctx context.Context, member string) ([]Loan, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+loanColumns+` FROM loans WHERE $1 = '' OR member_id::text = $1 ORDER BY created_at DESC`, member)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Loan, error) { return scanLoan(row) })
}

func (s *Store) Loan(ctx context.Context, id string) (Loan, error) {
	return scanLoan(s.pool.QueryRow(ctx, `SELECT `+loanColumns+` FROM loans WHERE id::text = $1`, id))
}

func (s *Store) EndLoan(ctx context.Context, id string, at time.Time, fee int) error {
	_, err := s.pool.Exec(ctx, `UPDATE loans SET returned_at = $2, late_fee = $3 WHERE id::text = $1`, id, at, fee)
	return err
}
