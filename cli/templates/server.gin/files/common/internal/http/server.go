package httpx

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/platform/idempotency"
	// @praxis:imports
)

// APIPrefix is where every route lives.
const APIPrefix = "/api/v1"

// AuthPrefix routes get the stricter AUTH_RATE_LIMIT_* limit as well as the global one.
const AuthPrefix = APIPrefix + "/auth"

// Options is what the engine is built from. cmd/api fills it; tests build it with fakes.
type Options struct {
	Config config.Config
	Log    *slog.Logger
	// Health holds startup/shutdown state and the readiness checks behind /api/v1/health/ready.
	Health      *Health
	Idempotency idempotency.Store
	// RateLimitStore keeps the rate-limit counters; this process's memory when nil.
	RateLimitStore RateLimitStore
	// Middleware from capabilities wired in cmd/api, run after the baseline and before the routes.
	Middleware []gin.HandlerFunc
}

// New builds the Gin engine without listening or connecting to anything. The
// order is the contract:
//
//  1. recovery, then the health probes (before everything else, so they never depend on it)
//  2. request ID -> access log -> error envelope -> security headers -> CORS
//  3. rate limits (global, then the stricter auth limit) -> body limit -> Idempotency-Key
//  4. capability middleware
//  5. the routes cmd/api mounts under /api/v1 -> 404 in the envelope
//
// Gin applies Use only to routes registered after it, so the routes are mounted on
// the returned engine afterwards.
func New(opts Options) (*gin.Engine, error) {
	cfg := opts.Config
	gin.SetMode(gin.ReleaseMode)
	engine := gin.New()
	// /api/v1/health/live/ is not /api/v1/health/live: paths match exactly on every stack.
	engine.RedirectTrailingSlash = false
	engine.RedirectFixedPath = false
	engine.HandleMethodNotAllowed = false
	engine.ContextWithFallback = true
	if err := engine.SetTrustedProxies(cfg.HTTP.TrustedProxies); err != nil {
		return nil, err
	}
	if len(cfg.HTTP.TrustedProxies) == 0 {
		engine.ForwardedByClientIP = false
	}
	rateLimitStore := opts.RateLimitStore
	if rateLimitStore == nil {
		rateLimitStore = NewMemoryRateLimitStore()
	}

	engine.Use(recovery())
	// Capability middleware that must see every request, the probes included.
	// @praxis:middleware-first
	opts.Health.register(engine)

	engine.Use(
		requestID(opts.Log, parseTrusted(cfg.HTTP.TrustedProxies)),
		accessLog(),
		errorEnvelope(!cfg.IsProduction),
		securityHeaders(cfg.IsProduction),
		cors(cfg.CORS.Origins),
		rateLimit("global", "", cfg.RateLimit.Global, rateLimitStore),
		rateLimit("auth", AuthPrefix, cfg.RateLimit.Auth, rateLimitStore),
		bodyLimit(cfg.HTTP.BodyLimitBytes),
		idempotencyMiddleware(opts.Idempotency, cfg.Idempotency.TTL, cfg.Idempotency.Lock, !cfg.IsProduction),
	)
	// @praxis:middleware
	engine.Use(opts.Middleware...)
	engine.NoRoute(notFound)
	return engine, nil
}

// Server is the HTTP server with the timeouts from config.
func Server(cfg config.HTTP, handler http.Handler) *http.Server {
	return &http.Server{
		Addr:              cfg.Address(),
		Handler:           handler,
		ReadHeaderTimeout: cfg.HeadersTimeout,
		ReadTimeout:       cfg.RequestTimeout,
		WriteTimeout:      cfg.RequestTimeout + 5*time.Second,
		IdleTimeout:       cfg.KeepAliveTimeout,
		MaxHeaderBytes:    1 << 20,
	}
}
