package main

import (
	"log/slog"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"example.com/{{projectName}}/internal/config"
	httpx "example.com/{{projectName}}/internal/http"
	"example.com/{{projectName}}/internal/platform/locks"
	// @praxis:imports
)

// dependencies is what feature modules receive. Each module takes what it needs
// from it; nothing else is global.
type dependencies struct {
	Config config.Config
	DB     *pgxpool.Pool
	Locks  *locks.Locks
	Log    *slog.Logger
	// @praxis:module-dependencies
}

// buildRouter builds the engine (internal/http) and mounts every module's routes.
// The contract test (openapi_test.go) builds the same router.
func buildRouter(opts httpx.Options, deps dependencies) (*gin.Engine, error) {
	engine, err := httpx.New(opts)
	if err != nil {
		return nil, err
	}
	registerRoutes(engine, deps)
	return engine, nil
}

// registerRoutes mounts the feature modules under /api/v1. Each module exports a
// Register function from its package (internal/modules/<feature>) and is mounted
// here, at the anchor, by `praxiflow add resource` or by hand:
//
//	orders.Register(api, orders.NewService(orders.NewRepository(deps.DB)))
//
// This is the one place modules are wired together. Add each route to
// openapi/openapi.yaml in the same change: TestOpenAPIDescribesEveryRoute fails
// when they disagree.
func registerRoutes(engine *gin.Engine, deps dependencies) {
	api := engine.Group(httpx.APIPrefix)
	// @praxis:routes
	_, _ = api, deps
}
