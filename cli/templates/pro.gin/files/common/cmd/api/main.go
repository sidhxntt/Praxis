package main

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/database"
	"example.com/{{projectName}}/internal/httpserver"
	// @praxis:imports
)

func main() {
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		client := &http.Client{Timeout: 2 * time.Second}
		response, err := client.Get(healthcheckURL(os.Getenv("HTTP_ADDRESS"))) // #nosec G107 G704 -- loopback probe of this process's own listener
		if err != nil {
			os.Exit(1)
		}
		status := response.StatusCode
		_ = response.Body.Close()
		if status != http.StatusOK {
			os.Exit(1)
		}
		return
	}
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.Load()
	if err != nil {
		log.Error("invalid configuration", "error", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := database.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Error("database startup failed", "error", err)
		os.Exit(1)
	}
	defer pool.Close()
	// @praxis:startup

	router, err := httpserver.New(log, cfg.TrustedProxies, pool.Ping)
	if err != nil {
		log.Error("router startup failed", "error", err)
		os.Exit(1)
	}
	server := &http.Server{
		Addr:              cfg.HTTPAddress,
		Handler:           router,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	failed := make(chan error, 1)
	go func() {
		if listenErr := server.ListenAndServe(); !errors.Is(listenErr, http.ErrServerClosed) {
			failed <- listenErr
		}
	}()

	select {
	case <-ctx.Done():
		log.Info("shutdown requested")
	case listenErr := <-failed:
		log.Error("server failed", "error", listenErr)
	}
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		log.Error("graceful shutdown failed", "error", err)
		os.Exit(1)
	}
}

// healthcheckURL probes the address the API listens on (HTTP_ADDRESS, default
// :8080) over loopback, so the Compose health check follows a changed port.
func healthcheckURL(address string) string {
	if address == "" {
		address = ":8080"
	}
	host, port, err := net.SplitHostPort(address)
	if err != nil || port == "" {
		port = "8080"
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	return "http://" + net.JoinHostPort(host, port) + "/api/v1/health/live"
}
