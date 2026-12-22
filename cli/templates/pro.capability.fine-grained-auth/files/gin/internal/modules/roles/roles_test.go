package roles

import (
	"context"
	"errors"
	"testing"

	httpx "example.com/{{projectName}}/internal/http"
)

type memoryStore struct{ roles map[string][]string }

func (s *memoryStore) RolesOf(_ context.Context, userID string) ([]string, error) {
	return append([]string{}, s.roles[userID]...), nil
}

func (s *memoryStore) Grant(_ context.Context, userID, role string) (bool, error) {
	if _, ok := s.roles[userID]; !ok {
		return false, nil
	}
	for _, existing := range s.roles[userID] {
		if existing == role {
			return true, nil
		}
	}
	s.roles[userID] = append(s.roles[userID], role)
	return true, nil
}

func (s *memoryStore) Revoke(_ context.Context, userID, role string) error {
	var kept []string
	for _, existing := range s.roles[userID] {
		if existing != role {
			kept = append(kept, existing)
		}
	}
	s.roles[userID] = kept
	return nil
}

func TestGrantAndRevokeApplyAtOnce(t *testing.T) {
	service := NewService(&memoryStore{roles: map[string][]string{"admin-1": {"admin"}, "user-1": {}}})
	ctx := context.Background()
	roles, err := service.Grant(ctx, "user-1", "admin")
	if err != nil || len(roles) != 1 {
		t.Fatalf("roles = %v (%v)", roles, err)
	}
	allowed, err := httpx.Allowed(roles, "admin", "read")
	if err != nil || !allowed {
		t.Errorf("a granted admin was refused: %v", err)
	}
	roles, err = service.Revoke(ctx, "user-1", "admin")
	if err != nil || len(roles) != 0 {
		t.Fatalf("roles = %v (%v)", roles, err)
	}
	if allowed, _ := httpx.Allowed(roles, "admin", "read"); allowed {
		t.Error("a user without roles was allowed")
	}
}

func TestUnknownRolesAndUsersAreRefused(t *testing.T) {
	service := NewService(&memoryStore{roles: map[string][]string{"user-1": {}}})
	if _, err := service.Grant(context.Background(), "user-1", "owner"); !errors.Is(err, ErrUnknownRole) {
		t.Errorf("an unknown role gave %v", err)
	}
	if _, err := service.Grant(context.Background(), "missing", "admin"); !errors.Is(err, ErrUserNotFound) {
		t.Errorf("an unknown user gave %v", err)
	}
}

func TestOnlyTheUserOrAnAdminListsRoles(t *testing.T) {
	service := NewService(&memoryStore{roles: map[string][]string{"admin-1": {"admin"}, "user-1": {}, "user-2": {}}})
	ctx := context.Background()
	if _, err := service.List(ctx, httpx.Principal{ID: "user-1"}, "user-1"); err != nil {
		t.Errorf("a user could not read their own roles: %v", err)
	}
	if _, err := service.List(ctx, httpx.Principal{ID: "user-2"}, "user-1"); err == nil {
		t.Error("a user read another user's roles")
	}
	if _, err := service.List(ctx, httpx.Principal{ID: "admin-1"}, "user-1"); err != nil {
		t.Errorf("an admin could not read a user's roles: %v", err)
	}
}
