package loans

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/config"
	httpx "github.com/acme/toolshed/internal/http"
)

// testEngine is the project's engine with this module mounted, and nothing behind it.
func testEngine(t *testing.T) *gin.Engine {
	t.Helper()
	cfg, err := config.Load(func(string) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	engine, err := httpx.New(httpx.Options{Config: cfg, Log: log, Health: httpx.NewHealth(log, time.Second)})
	if err != nil {
		t.Fatal(err)
	}
	Register(engine.Group(httpx.APIPrefix), NewService(nil, nil), next)
	return engine
}

func call(t *testing.T, engine *gin.Engine, method, path string, body any) (int, map[string]any) {
	t.Helper()
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		reader = strings.NewReader(string(encoded))
	}
	request := httptest.NewRequest(method, path, reader)
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	engine.ServeHTTP(recorder, request)
	var decoded map[string]any
	if recorder.Body.Len() > 0 {
		if err := json.Unmarshal(recorder.Body.Bytes(), &decoded); err != nil {
			t.Fatalf("%s %s answered %d with %q", method, path, recorder.Code, recorder.Body.String())
		}
	}
	return recorder.Code, decoded
}

func next(c *gin.Context) { c.Next() }

func TestRefusesALongLoan(t *testing.T) {
	status, body := call(t, testEngine(t), "POST", "/api/tools/1/loans", map[string]any{"days": 31})
	if status != 400 || body["error"] != errDays.Message {
		t.Fatalf("a loan of 31 days gave %d %v", status, body)
	}
}
