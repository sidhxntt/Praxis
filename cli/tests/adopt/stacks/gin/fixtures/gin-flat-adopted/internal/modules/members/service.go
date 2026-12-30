package members

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

// Store is the data access the service needs.
type Store interface {
	Add(ctx context.Context, name, pin, role string) (Member, error)
	ByPin(ctx context.Context, name, pin string) (Member, error)
	AddSession(ctx context.Context, token, member string) error
	BySession(ctx context.Context, token string) (Member, error)
}

// Service holds the rules of membership.
type Service struct {
	store Store
	admin string
}

// NewService returns the service over a store; the member with the admin's name is the admin.
func NewService(store Store, admin string) *Service { return &Service{store: store, admin: admin} }

// Register adds a member.
func (s *Service) Register(ctx context.Context, body credentials) (Member, error) {
	role := "member"
	if body.Name == s.admin {
		role = "admin"
	}
	member, err := s.store.Add(ctx, body.Name, hash(body.Pin), role)
	if errors.Is(err, errTaken) {
		return Member{}, errNameTaken
	}
	if err != nil {
		return Member{}, errRegister
	}
	return member, nil
}

// Login gives a member a new token.
func (s *Service) Login(ctx context.Context, body credentials) (string, Member, error) {
	member, err := s.store.ByPin(ctx, body.Name, hash(body.Pin))
	if err != nil {
		return "", Member{}, errWrongPin
	}
	token := make([]byte, 24)
	_, _ = rand.Read(token)
	if err := s.store.AddSession(ctx, hash(hex.EncodeToString(token)), member.ID); err != nil {
		return "", Member{}, errSession
	}
	return hex.EncodeToString(token), member, nil
}

// BySession is the member a token was given to.
func (s *Service) BySession(ctx context.Context, token string) (Member, error) {
	return s.store.BySession(ctx, hash(token))
}

func hash(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}

// @praxis:service
