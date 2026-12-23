package main

import (
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"go.yaml.in/yaml/v3"

	"example.com/{{projectName}}/internal/config"
	httpx "example.com/{{projectName}}/internal/http"
)

// ginParameter matches a gin path parameter (:id) or wildcard (*path).
var ginParameter = regexp.MustCompile(`[:*]([A-Za-z0-9_]+)`)

// testRouter is the router main builds, with nothing connected.
func testRouter(t *testing.T) []string {
	t.Helper()
	cfg, err := config.Load(func(key string) string { return testEnvironment[key] })
	require.NoError(t, err)
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	router, err := buildRouter(httpx.Options{Config: cfg, Log: log, Health: httpx.NewHealth(log, cfg.Health.CheckTimeout)},
		dependencies{Config: cfg, Log: log})
	require.NoError(t, err)
	var served []string
	for _, route := range router.Routes() {
		served = append(served, route.Method+" "+ginParameter.ReplaceAllString(route.Path, "{$1}"))
	}
	sort.Strings(served)
	return served
}

// testEnvironment holds the values the base configuration and the capabilities need in tests.
var testEnvironment = map[string]string{
	"APP_ENV": "test",
	// @praxis:config
}

// TestOpenAPIDescribesEveryRoute keeps openapi/openapi.yaml, the contract a frontend
// generates its typed client from, equal to the routes the router serves: a route
// without an operation, or an operation without a route, fails the build.
func TestOpenAPIDescribesEveryRoute(t *testing.T) {
	served := testRouter(t)
	raw, err := os.ReadFile(filepath.Join("..", "..", "openapi", "openapi.yaml"))
	require.NoError(t, err)
	var document struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	require.NoError(t, yaml.Unmarshal(raw, &document))
	var described []string
	for path, item := range document.Paths {
		for method := range item {
			switch method {
			case "get", "put", "post", "delete", "options", "head", "patch", "trace":
				described = append(described, strings.ToUpper(method)+" "+path)
			}
		}
	}
	sort.Strings(described)
	require.Equal(t, served, described, "openapi/openapi.yaml must describe exactly the routes cmd/api registers")
}

// TestEveryRouteIsUnderTheAPIPrefix: feature routes live under /api/v1 (spec 5.5).
func TestEveryRouteIsUnderTheAPIPrefix(t *testing.T) {
	for _, route := range testRouter(t) {
		path := strings.SplitN(route, " ", 2)[1]
		if path == "/metrics" || strings.HasPrefix(path, "/ws/v1/") {
			continue
		}
		require.True(t, strings.HasPrefix(path, httpx.APIPrefix+"/"), "%s is outside %s", route, httpx.APIPrefix)
	}
}
