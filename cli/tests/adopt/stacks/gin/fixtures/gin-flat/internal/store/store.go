// Package store holds every query.
package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNotFound = errors.New("not found")
	ErrTaken    = errors.New("taken")
)

type Store struct{ pool *pgxpool.Pool }

func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

type Member struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

func (s *Store) AddMember(ctx context.Context, name, pin, role string) (Member, error) {
	var m Member
	err := s.pool.QueryRow(ctx, `INSERT INTO members (name, pin_hash, role) VALUES ($1, $2, $3) RETURNING id::text, name, role`, name, pin, role).Scan(&m.ID, &m.Name, &m.Role)
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return m, ErrTaken
	}
	return m, err
}

func (s *Store) MemberByPin(ctx context.Context, name, pin string) (Member, error) {
	var m Member
	err := s.pool.QueryRow(ctx, `SELECT id::text, name, role FROM members WHERE name = $1 AND pin_hash = $2`, name, pin).Scan(&m.ID, &m.Name, &m.Role)
	return m, err
}

func (s *Store) AddSession(ctx context.Context, token, member string) error {
	_, err := s.pool.Exec(ctx, `INSERT INTO sessions (token_hash, member_id, expires_at) VALUES ($1, $2::uuid, now() + interval '30 days')`, token, member)
	return err
}

func (s *Store) MemberBySession(ctx context.Context, token string) (Member, error) {
	var m Member
	err := s.pool.QueryRow(ctx, `SELECT m.id::text, m.name, m.role FROM sessions s
		JOIN members m ON m.id = s.member_id
		WHERE s.token_hash = $1 AND s.expires_at > now()`, token).Scan(&m.ID, &m.Name, &m.Role)
	return m, err
}

type Tool struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	DailyFee  int       `json:"dailyFee"`
	Lent      bool      `json:"lent"`
	CreatedAt time.Time `json:"createdAt"`
}

const toolColumns = `t.id::text, t.title, t.daily_fee, EXISTS (SELECT 1 FROM loans l WHERE l.tool_id = t.id AND l.returned_at IS NULL), t.created_at`

func scanTool(row pgx.Row) (Tool, error) {
	var t Tool
	err := row.Scan(&t.ID, &t.Title, &t.DailyFee, &t.Lent, &t.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return t, ErrNotFound
	}
	return t, err
}

func (s *Store) Tools(ctx context.Context, limit int) ([]Tool, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+toolColumns+` FROM tools t ORDER BY t.created_at DESC, t.id LIMIT $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Tool, error) { return scanTool(row) })
}

func (s *Store) Tool(ctx context.Context, id string) (Tool, error) {
	return scanTool(s.pool.QueryRow(ctx, `SELECT `+toolColumns+` FROM tools t WHERE t.id::text = $1`, id))
}

func (s *Store) AddTool(ctx context.Context, title string, fee int) (Tool, error) {
	return scanTool(s.pool.QueryRow(ctx, `INSERT INTO tools AS t (title, daily_fee) VALUES ($1, $2) RETURNING `+toolColumns, title, fee))
}
