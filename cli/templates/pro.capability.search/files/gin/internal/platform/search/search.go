// Package search is the Elasticsearch adapter (search).
package search

import (
	"context"
	"fmt"

	"github.com/elastic/go-elasticsearch/v9"

	"example.com/{{projectName}}/internal/config"
)

// Search owns the client. New does no I/O; Start verifies the cluster answers.
type Search struct {
	client *elasticsearch.Client
	cfg    config.Search
}

// New builds the client from the typed config.
func New(cfg config.Search) (*Search, error) {
	options := []elasticsearch.Option{elasticsearch.WithAddresses(cfg.URL)}
	if cfg.APIKey != "" {
		options = append(options, elasticsearch.WithAPIKey(cfg.APIKey))
	}
	client, err := elasticsearch.New(options...)
	if err != nil {
		return nil, fmt.Errorf("create the Elasticsearch client: %w", err)
	}
	return &Search{client: client, cfg: cfg}, nil
}

// Client is the Elasticsearch client.
func (s *Search) Client() *elasticsearch.Client { return s.client }

// Name implements lifecycle.Component.
func (s *Search) Name() string { return "search" }

// Start verifies that Elasticsearch answers.
func (s *Search) Start(ctx context.Context) error { return s.Check(ctx) }

// Stop has nothing to release.
func (s *Search) Stop(context.Context) error { return nil }

// Check is the readiness check: a ping.
func (s *Search) Check(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, s.cfg.RequestTimeout)
	defer cancel()
	response, err := s.client.Ping(s.client.Ping.WithContext(ctx))
	if err != nil {
		return fmt.Errorf("ping Elasticsearch: %w", err)
	}
	defer func() { _ = response.Body.Close() }()
	if response.IsError() {
		return fmt.Errorf("ping Elasticsearch: %s", response.Status())
	}
	return nil
}
