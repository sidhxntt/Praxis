package auth

import (
	"context"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"

	"example.com/{{projectName}}/internal/config"
	httpx "example.com/{{projectName}}/internal/http"
)

// BcryptCost is the work factor: about a quarter of a second per hash on current hardware.
const BcryptCost = 12

// MaxPasswordBytes is bcrypt's input limit. The binding tags count characters, so a
// password of 72 characters or fewer can still be longer than this in UTF-8 (37 "é"
// are 74 bytes); bcrypt refuses it, and Register answers 422 rather than a 500.
const MaxPasswordBytes = 72

// Store is the data access the service needs (repository.go implements it).
type Store interface {
	CreateUser(ctx context.Context, email, passwordHash string) (user, bool, error)
	UserByEmail(ctx context.Context, email string) (user, bool, error)
	UserByID(ctx context.Context, id string) (user, bool, error)
	Revoke(ctx context.Context, tokenID string, expiresAt time.Time) (bool, error)
	Revoked(ctx context.Context, tokenID string) (bool, error)
}

// Service is sign-up, sign-in, the current user and the refresh-token rotation. It
// knows nothing about HTTP, and implements httpx.Verifier for RequireAuth.
type Service struct {
	store  Store
	tokens tokens
	cost   int
	decoy  func() []byte
}

// NewService returns the service; cost is BcryptCost unless a test lowers it.
func NewService(store Store, cfg config.Auth) *Service {
	service := &Service{store: store, tokens: tokens{cfg: cfg}, cost: BcryptCost}
	// Compared when the email is unknown, so a sign-in takes as long whether or not the account exists.
	service.decoy = sync.OnceValue(func() []byte {
		hash, _ := bcrypt.GenerateFromPassword([]byte("praxis-decoy-password"), service.cost)
		return hash
	})
	return service
}

// Session is a signed-in user and their tokens.
type Session struct {
	User User
	Pair Pair
}

// User is the public part of an account.
type User struct {
	ID    string
	Email string
}

func normalise(email string) string { return strings.ToLower(strings.TrimSpace(email)) }

// Register creates an account and signs it in.
func (s *Service) Register(ctx context.Context, email, password string) (Session, error) {
	if len(password) > MaxPasswordBytes {
		return Session{}, httpx.Validation(httpx.Details{"password": {"Use at most 72 bytes."}})
	}
	hash, err := hashPassword(password, s.cost)
	if err != nil {
		return Session{}, err
	}
	created, ok, err := s.store.CreateUser(ctx, normalise(email), hash)
	if err != nil {
		return Session{}, err
	}
	if !ok {
		return Session{}, ErrEmailTaken
	}
	return s.session(created)
}

// Login checks the password and signs the user in.
func (s *Service) Login(ctx context.Context, email, password string) (Session, error) {
	found, ok, err := s.store.UserByEmail(ctx, normalise(email))
	if err != nil {
		return Session{}, err
	}
	hash := s.decoy()
	if ok {
		hash = []byte(found.PasswordHash)
	}
	if bcrypt.CompareHashAndPassword(hash, []byte(password)) != nil || !ok {
		return Session{}, ErrInvalidCredentials
	}
	return s.session(found)
}

// Me is the signed-in user's account.
func (s *Service) Me(ctx context.Context, principal httpx.Principal) (User, error) {
	found, ok, err := s.store.UserByID(ctx, principal.ID)
	if err != nil {
		return User{}, err
	}
	if !ok {
		return User{}, ErrUserNotFound
	}
	return User{ID: found.ID, Email: found.Email}, nil
}

// Refresh exchanges a refresh token for a new pair, exactly once: the revocation
// insert is the single point of truth.
func (s *Service) Refresh(ctx context.Context, raw string) (Pair, error) {
	parsed, err := s.tokens.parse(raw, refreshToken)
	if err != nil {
		return Pair{}, ErrInvalidRefresh
	}
	first, err := s.store.Revoke(ctx, parsed.ID, parsed.ExpiresAt.Time)
	if err != nil {
		return Pair{}, err
	}
	if !first {
		return Pair{}, ErrInvalidRefresh
	}
	return s.tokens.issue(parsed.Subject, parsed.Email)
}

// Revoke signs a refresh token out; revoking one that is already revoked succeeds.
func (s *Service) Revoke(ctx context.Context, raw string) error {
	parsed, err := s.tokens.parse(raw, refreshToken)
	if err != nil {
		return ErrInvalidRefresh
	}
	_, err = s.store.Revoke(ctx, parsed.ID, parsed.ExpiresAt.Time)
	return err
}

// VerifyAccess implements httpx.Verifier: a valid, unrevoked access token.
func (s *Service) VerifyAccess(ctx context.Context, raw string) (httpx.Principal, error) {
	parsed, err := s.tokens.parse(raw, accessToken)
	if err != nil {
		return httpx.Principal{}, err
	}
	revoked, err := s.store.Revoked(ctx, parsed.ID)
	if err != nil {
		return httpx.Principal{}, err
	}
	if revoked {
		return httpx.Principal{}, errInvalidToken
	}
	return httpx.Principal{ID: parsed.Subject, Email: parsed.Email}, nil
}

func (s *Service) session(account user) (Session, error) {
	pair, err := s.tokens.issue(account.ID, account.Email)
	if err != nil {
		return Session{}, err
	}
	return Session{User: User{ID: account.ID, Email: account.Email}, Pair: pair}, nil
}
