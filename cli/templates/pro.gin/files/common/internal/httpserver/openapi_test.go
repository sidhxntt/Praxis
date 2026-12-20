package httpserver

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
	"gopkg.in/yaml.v3"
)

// ginParameter matches a gin path parameter (:room) or wildcard (*path).
var ginParameter = regexp.MustCompile(`[:*]([A-Za-z0-9_]+)`)

// TestOpenAPIDescribesEveryRoute keeps openapi/openapi.yaml, the contract a frontend generates its
// typed client from, equal to the routes the router serves: a route without an OpenAPI operation,
// or an operation without a route, fails the build.
func TestOpenAPIDescribesEveryRoute(t *testing.T) {
	router, err := New(slog.New(slog.NewJSONHandler(io.Discard, nil)), nil)
	require.NoError(t, err)
	var served []string
	for _, route := range router.Routes() {
		served = append(served, route.Method+" "+ginParameter.ReplaceAllString(route.Path, "{$1}"))
	}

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

	sort.Strings(served)
	sort.Strings(described)
	require.Equal(t, served, described,
		"openapi/openapi.yaml must describe exactly the routes internal/httpserver registers")
}
