package tools

import (
	"context"
	"errors"
)

// Store is the data access the service needs.
type Store interface {
	List(ctx context.Context, limit int) ([]Tool, error)
	Get(ctx context.Context, id string) (Tool, error)
	Add(ctx context.Context, title string, fee int) (Tool, error)
}

// Service holds the rules of the tools.
type Service struct {
	store Store
}

// NewService returns the service over a store.
func NewService(store Store) *Service { return &Service{store: store} }

// List is the newest tools.
func (s *Service) List(ctx context.Context, limit int) ([]Tool, error) {
	tools, err := s.store.List(ctx, limit)
	if err != nil {
		return nil, errReadTools
	}
	return tools, nil
}

// Get is one tool.
func (s *Service) Get(ctx context.Context, id string) (Tool, error) {
	tool, err := s.store.Get(ctx, id)
	if errors.Is(err, errNotFound) {
		return Tool{}, errNoSuchTool
	}
	if err != nil {
		return Tool{}, errReadTool
	}
	return tool, nil
}

// Add adds a tool.
func (s *Service) Add(ctx context.Context, body newTool) (Tool, error) {
	tool, err := s.store.Add(ctx, body.Title, body.DailyFee)
	if err != nil {
		return Tool{}, errAddTool
	}
	return tool, nil
}

// @praxis:service
