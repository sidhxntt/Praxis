package httpx

import (
	"context"
	"log/slog"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
)

// The three probes, identical on every Praxis stack (no trailing slash):
//
//	GET /api/v1/health/live     200 {"status":"ok"} while the process runs
//	GET /api/v1/health/ready    200 {"status":"ready"}, or 503 {"status":"unavailable"}
//	                            when a dependency check fails, before startup
//	                            finishes or while shutting down
//	GET /api/v1/health/startup  200 {"status":"ready"} once startup has finished,
//	                            503 {"status":"unavailable"} until then
//
// New registers them before every other middleware, so they never depend on
// authentication, rate limits or a module.
const (
	LivePath    = "/api/v1/health/live"
	ReadyPath   = "/api/v1/health/ready"
	StartupPath = "/api/v1/health/startup"
)

// Check is one readiness check ("database", "cache").
type Check struct {
	Name string
	Run  func(context.Context) error
}

// Health is the probes' state: whether startup finished, whether shutdown began,
// and the readiness checks.
type Health struct {
	log          *slog.Logger
	timeout      time.Duration
	started      atomic.Bool
	shuttingDown atomic.Bool
	mu           sync.Mutex
	checks       []Check
}

// NewHealth returns the probes' state; timeout bounds each check.
func NewHealth(log *slog.Logger, timeout time.Duration) *Health {
	return &Health{log: log, timeout: timeout}
}

// Add registers a readiness check.
func (h *Health) Add(check Check) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.checks = append(h.checks, check)
}

// MarkStarted is called once the server listens.
func (h *Health) MarkStarted() { h.started.Store(true) }

// MarkShuttingDown is called when shutdown begins; readiness answers 503 from then on.
func (h *Health) MarkShuttingDown() { h.shuttingDown.Store(true) }

func (h *Health) register(engine *gin.Engine) {
	engine.GET(LivePath, func(c *gin.Context) { send(c, http.StatusOK, "ok") })
	engine.GET(ReadyPath, h.ready)
	engine.GET(StartupPath, func(c *gin.Context) {
		if h.started.Load() {
			send(c, http.StatusOK, "ready")
			return
		}
		send(c, http.StatusServiceUnavailable, "unavailable")
	})
}

func (h *Health) ready(c *gin.Context) {
	if !h.started.Load() || h.shuttingDown.Load() {
		send(c, http.StatusServiceUnavailable, "unavailable")
		return
	}
	h.mu.Lock()
	checks := append([]Check(nil), h.checks...)
	h.mu.Unlock()
	failures := make([]error, len(checks))
	var wait sync.WaitGroup
	for index, check := range checks {
		wait.Add(1)
		go func() {
			defer wait.Done()
			ctx, cancel := context.WithTimeout(c.Request.Context(), h.timeout)
			defer cancel()
			failures[index] = check.Run(ctx)
		}()
	}
	wait.Wait()
	healthy := true
	for index, err := range failures {
		if err != nil {
			healthy = false
			h.log.Warn("readiness check failed", "check", checks[index].Name, "error", err)
		}
	}
	if !healthy {
		send(c, http.StatusServiceUnavailable, "unavailable")
		return
	}
	send(c, http.StatusOK, "ready")
}

func send(c *gin.Context, status int, value string) {
	c.Header("Cache-Control", "no-store")
	c.JSON(status, gin.H{"status": value})
}
