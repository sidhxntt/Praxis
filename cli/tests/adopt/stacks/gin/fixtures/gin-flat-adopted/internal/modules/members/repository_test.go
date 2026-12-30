package members

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Needs a migrated database at TEST_DATABASE_URL.
func TestANameIsTakenOnce(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	s := NewRepository(pool)
	member, err := s.Add(ctx, "nora", "x", "member")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = pool.Exec(ctx, `DELETE FROM members WHERE id = $1::uuid`, member.ID) }()
	if _, err := s.Add(ctx, "nora", "y", "member"); !errors.Is(err, errTaken) {
		t.Fatalf("a second nora gave %v", err)
	}
}
