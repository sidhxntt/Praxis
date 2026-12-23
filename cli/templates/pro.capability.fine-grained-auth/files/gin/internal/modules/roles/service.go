package roles

import (
	"context"
	"slices"

	httpx "example.com/{{projectName}}/internal/http"
)

// Known are the roles the policy (internal/http/authorize.go) names.
var Known = []string{"admin"}

// Store is the data access the service needs (repository.go implements it).
type Store interface {
	RolesOf(ctx context.Context, userID string) ([]string, error)
	Grant(ctx context.Context, userID, role string) (bool, error)
	Revoke(ctx context.Context, userID, role string) error
}

// Service holds the role rules; it knows nothing about HTTP.
type Service struct {
	store Store
}

// NewService returns the service.
func NewService(store Store) *Service { return &Service{store: store} }

// RolesOf is a user's roles, sorted (httpx.RolesOf).
func (s *Service) RolesOf(ctx context.Context, userID string) ([]string, error) {
	roles, err := s.store.RolesOf(ctx, userID)
	if err != nil {
		return nil, err
	}
	slices.Sort(roles)
	return roles, nil
}

// List is a user's roles, for the user themselves or an admin.
func (s *Service) List(ctx context.Context, caller httpx.Principal, userID string) ([]string, error) {
	if caller.ID != userID {
		callerRoles, err := s.RolesOf(ctx, caller.ID)
		if err != nil {
			return nil, err
		}
		allowed, err := httpx.Allowed(callerRoles, "roles", "read")
		if err != nil {
			return nil, err
		}
		if !allowed {
			return nil, httpx.Forbidden("You do not have permission to do this.")
		}
	}
	return s.RolesOf(ctx, userID)
}

// Grant gives a user a known role; granting it again changes nothing.
func (s *Service) Grant(ctx context.Context, userID, role string) ([]string, error) {
	if !slices.Contains(Known, role) {
		return nil, ErrUnknownRole
	}
	found, err := s.store.Grant(ctx, userID, role)
	if err != nil {
		return nil, err
	}
	if !found {
		return nil, ErrUserNotFound
	}
	return s.RolesOf(ctx, userID)
}

// Revoke takes a role away; revoking one the user does not have changes nothing.
func (s *Service) Revoke(ctx context.Context, userID, role string) ([]string, error) {
	if !slices.Contains(Known, role) {
		return nil, ErrUnknownRole
	}
	if err := s.store.Revoke(ctx, userID, role); err != nil {
		return nil, err
	}
	return s.RolesOf(ctx, userID)
}
