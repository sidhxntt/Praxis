package auth

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"example.com/{{projectName}}/internal/config"
	httpx "example.com/{{projectName}}/internal/http"
)

// memoryStore is the Store in memory, with the repository's rules.
type memoryStore struct {
	mu      sync.Mutex
	users   map[string]user
	revoked map[string]bool
}

func newService() *Service {
	store := &memoryStore{users: map[string]user{}, revoked: map[string]bool{}}
	service := NewService(store, config.Auth{SigningKey: "test-only-jwt-signing-key-0123456789abcdef", Issuer: "test-api", AccessTTL: time.Minute, RefreshTTL: time.Hour})
	service.cost = bcrypt.MinCost
	return service
}

func (s *memoryStore) CreateUser(_ context.Context, email, hash string) (user, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.users {
		if existing.Email == email {
			return user{}, false, nil
		}
	}
	created := user{ID: fmt.Sprintf("user-%d", len(s.users)+1), Email: email, PasswordHash: hash}
	s.users[created.ID] = created
	return created, true, nil
}

func (s *memoryStore) UserByEmail(_ context.Context, email string) (user, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.users {
		if existing.Email == email {
			return existing, true, nil
		}
	}
	return user{}, false, nil
}

func (s *memoryStore) UserByID(_ context.Context, id string) (user, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	found, ok := s.users[id]
	return found, ok, nil
}

func (s *memoryStore) Revoke(_ context.Context, id string, _ time.Time) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	first := !s.revoked[id]
	s.revoked[id] = true
	return first, nil
}

func (s *memoryStore) Revoked(_ context.Context, id string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.revoked[id], nil
}

func TestRegisterLoginAndMe(t *testing.T) {
	service := newService()
	ctx := context.Background()
	session, err := service.Register(ctx, " Probe@Example.com ", "a-long-password")
	if err != nil {
		t.Fatal(err)
	}
	if session.User.Email != "probe@example.com" {
		t.Errorf("email = %q, want it trimmed and lower-cased", session.User.Email)
	}
	if _, err := service.Register(ctx, "probe@example.com", "a-long-password"); !errors.Is(err, ErrEmailTaken) {
		t.Errorf("a second registration gave %v", err)
	}
	if _, err := service.Login(ctx, "probe@example.com", "wrong-password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("a wrong password gave %v", err)
	}
	if _, err := service.Login(ctx, "nobody@example.com", "a-long-password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Errorf("an unknown email gave %v", err)
	}
	login, err := service.Login(ctx, "PROBE@example.com", "a-long-password")
	if err != nil {
		t.Fatal(err)
	}
	principal, err := service.VerifyAccess(ctx, login.Pair.Access)
	if err != nil {
		t.Fatal(err)
	}
	me, err := service.Me(ctx, principal)
	if err != nil || me.Email != "probe@example.com" {
		t.Errorf("me = %+v (%v)", me, err)
	}
}

func TestRegisterRefusesAPasswordOverBcryptsLimit(t *testing.T) {
	service := newService()
	ctx := context.Background()
	// 37 characters pass the binding tags, but are 74 bytes: more than bcrypt reads.
	for _, password := range []string{strings.Repeat("é", 37), strings.Repeat("a", MaxPasswordBytes+1)} {
		_, err := service.Register(ctx, "long@example.com", password)
		var refused *httpx.Error
		if !errors.As(err, &refused) || refused.Status != http.StatusUnprocessableEntity || refused.Code != "validation_failed" || len(refused.Details["password"]) == 0 {
			t.Errorf("a %d-byte password gave %v, want 422 validation_failed on password", len(password), err)
		}
	}
	if _, err := service.Register(ctx, "edge@example.com", strings.Repeat("a", MaxPasswordBytes)); err != nil {
		t.Errorf("a %d-byte password was refused: %v", MaxPasswordBytes, err)
	}
}

func TestTokensAreCheckedForTypeSignatureAndRevocation(t *testing.T) {
	service := newService()
	ctx := context.Background()
	session, err := service.Register(ctx, "probe@example.com", "a-long-password")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.VerifyAccess(ctx, session.Pair.Refresh); err == nil {
		t.Error("a refresh token was accepted as an access token")
	}
	if _, err := service.VerifyAccess(ctx, session.Pair.Access+"x"); err == nil {
		t.Error("a token with a changed signature was accepted")
	}
	rotated, err := service.Refresh(ctx, session.Pair.Refresh)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.Refresh(ctx, session.Pair.Refresh); !errors.Is(err, ErrInvalidRefresh) {
		t.Errorf("a used refresh token gave %v", err)
	}
	if _, err := service.VerifyAccess(ctx, rotated.Access); err != nil {
		t.Errorf("the rotated access token was refused: %v", err)
	}
	if err := service.Revoke(ctx, rotated.Refresh); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Refresh(ctx, rotated.Refresh); !errors.Is(err, ErrInvalidRefresh) {
		t.Errorf("a revoked refresh token gave %v", err)
	}
}

func TestServiceIsAVerifier(t *testing.T) {
	var _ httpx.Verifier = newService()
}
