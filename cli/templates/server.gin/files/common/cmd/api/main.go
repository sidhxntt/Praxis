// Command api is the composition root: the only place that reads the environment
// and the only place adapters, middleware and modules are wired together. The
// order is the contract:
//
//	config -> logger -> platform adapters (lifecycle) -> router -> start adapters
//	-> listen -> on SIGTERM/SIGINT: stop accepting, drain, stop workers,
//	stop adapters in reverse, exit 0
//
// Capabilities and generators insert code at the @praxis: anchors.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"

	"example.com/{{projectName}}/internal/config"
	httpx "example.com/{{projectName}}/internal/http"
	"example.com/{{projectName}}/internal/platform/database"
	"example.com/{{projectName}}/internal/platform/idempotency"
	"example.com/{{projectName}}/internal/platform/lifecycle"
	"example.com/{{projectName}}/internal/platform/locks"
	"example.com/{{projectName}}/internal/platform/logger"
	// @praxis:imports
)

// serviceName is on every log line.
const serviceName = "{{projectName}}-api"

func main() {
	// `api healthcheck` is the container HEALTHCHECK: it probes the running server's
	// live endpoint over loopback and exits 0 or 1.
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		os.Exit(healthcheck())
	}
	os.Exit(run())
}

func run() int {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		// Reached before the logger exists, so it goes to stderr; the message names the variable.
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	// @praxis:config

	log := logger.New(os.Stdout, cfg.Log.Level, serviceName)
	slog.SetDefault(log)
	lc := lifecycle.New(log, cfg.Shutdown.TaskTimeout)
	health := httpx.NewHealth(log, cfg.Health.CheckTimeout)
	ctx := context.Background()

	db, err := database.New(cfg.Database)
	if err != nil {
		log.Error("startup failed", "error", err)
		return 1
	}
	lifecycle.Register(lc, db)
	health.Add(httpx.Check{Name: "database", Run: db.Check})
	idempotencyStore := idempotency.NewPostgres(db.Pool())
	lifecycle.Register(lc, idempotency.NewPurger(idempotencyStore, log, 15*time.Minute))
	// Capability middleware (internal/http runs it after the baseline, before the routes).
	var middleware []gin.HandlerFunc
	// Rate-limit counters stay in this process's memory unless a capability sets a shared store here.
	var rateLimitStore httpx.RateLimitStore
	// What feature modules receive (routes.go); capabilities add their adapters to it.
	deps := dependencies{Config: cfg, DB: db.Pool(), Locks: locks.New(db.Pool()), Log: log}
	// @praxis:platform

	router, err := buildRouter(httpx.Options{
		Config:         cfg,
		Log:            log,
		Health:         health,
		Idempotency:    idempotencyStore,
		RateLimitStore: rateLimitStore,
		Middleware:     middleware,
	}, deps)
	if err != nil {
		log.Error("startup failed", "error", err)
		return 1
	}
	server := httpx.Server(cfg.HTTP, router)

	// Signals are caught for the whole run: a second SIGTERM reaches the running
	// shutdown (which logs it) instead of killing the process mid-drain.
	signals := make(chan os.Signal, 4)
	signal.Notify(signals, syscall.SIGINT, syscall.SIGTERM)

	var once sync.Once
	exitCode := 0
	shutdown := func(reason string) int {
		once.Do(func() {
			begun := time.Now()
			log.Info("shutdown started", "reason", reason)
			health.MarkShuttingDown()
			drain, cancel := context.WithTimeout(ctx, cfg.Shutdown.DrainTimeout)
			if err := server.Shutdown(drain); err != nil && !errors.Is(err, http.ErrServerClosed) {
				log.Error("shutdown step failed", "step", "http", "error", err)
				_ = server.Close()
				exitCode = 1
			}
			cancel()
			// Workers and schedulers stop here, after the last request has drained.
			// @praxis:shutdown
			if err := lc.Stop(ctx); err != nil {
				log.Error("shutdown step failed", "step", "platform", "error", err)
				exitCode = 1
			}
			log.Info("shutdown finished", "duration_ms", time.Since(begun).Milliseconds(), "exit_code", exitCode)
		})
		return exitCode
	}

	if err := lc.Start(ctx); err != nil {
		log.Error("startup failed", "error", err)
		shutdown("startup failed")
		return 1
	}
	// @praxis:startup
	select {
	case sig := <-signals:
		// A signal during startup has already begun shutdown; do not open the port behind it.
		return shutdown(sig.String())
	default:
	}
	listener, err := (&net.ListenConfig{}).Listen(ctx, "tcp", server.Addr)
	if err != nil {
		log.Error("startup failed", "error", err)
		shutdown("startup failed")
		return 1
	}
	served := make(chan error, 1)
	go func() { served <- server.Serve(listener) }()
	health.MarkStarted()
	log.Info("started", "address", listener.Addr().String(), "environment", cfg.Environment)

	select {
	case sig := <-signals:
		go func() {
			for again := range signals {
				log.Warn("shutdown already in progress", "signal", again.String())
			}
		}()
		return shutdown(sig.String())
	case err := <-served:
		log.Error("server failed", "error", err)
		shutdown("server failed")
		return 1
	}
}

// healthcheck asks this process's own live probe over loopback.
func healthcheck() int {
	url, err := healthcheckURL(os.Getenv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 1
	}
	response, err := http.DefaultClient.Do(request) // #nosec G107 G704 -- loopback probe of this process's own listener
	if err != nil {
		return 1
	}
	_ = response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return 1
	}
	return 0
}

// healthcheckURL is the live probe on the address the API listens on (PORT or
// HTTP_ADDRESS), so the container health check follows a changed port.
func healthcheckURL(getenv config.Getenv) (string, error) {
	host, port, err := config.ListenAddress(getenv)
	if err != nil {
		return "", err
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	return "http://" + net.JoinHostPort(host, strconv.Itoa(port)) + httpx.LivePath, nil
}
