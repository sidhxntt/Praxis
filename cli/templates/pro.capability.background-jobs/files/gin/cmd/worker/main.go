// Command worker is the composition root of the worker process: it runs the jobs the
// modules define (their jobs.go) from the Redis queue. On SIGTERM or SIGINT it stops
// taking tasks, lets running ones finish (SHUTDOWN_DRAIN_TIMEOUT_MS) and exits 0.
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/hibiken/asynq"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/modules/example"
	"example.com/{{projectName}}/internal/platform/heartbeat"
	"example.com/{{projectName}}/internal/platform/logger"
	"example.com/{{projectName}}/internal/platform/queue"
	// @praxis:imports
)

const processName = "worker"

func main() {
	// `worker healthcheck` is the container HEALTHCHECK: the heartbeat must be fresh.
	if len(os.Args) == 2 && os.Args[1] == "healthcheck" {
		os.Exit(heartbeat.Check(processName))
	}
	os.Exit(run())
}

func run() int {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}
	log := logger.New(os.Stdout, cfg.Log.Level, "{{projectName}}-worker")
	option, err := queue.RedisOption(cfg.Redis)
	if err != nil {
		log.Error("startup failed", "error", err)
		return 1
	}
	server := asynq.NewServer(option, asynq.Config{
		Concurrency:     10,
		Queues:          map[string]int{"critical": 6, "default": 3, "low": 1},
		ShutdownTimeout: cfg.Shutdown.DrainTimeout,
		Logger:          queue.Logger(log),
	})
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	// @praxis:platform

	mux := asynq.NewServeMux()
	mux.HandleFunc(example.TypeProcess, example.HandleProcess)
	// @praxis:jobs

	go heartbeat.Run(ctx, processName)
	log.Info("started")
	// Run returns after SIGTERM or SIGINT, once the running tasks have finished.
	if err := server.Run(mux); err != nil {
		log.Error("worker stopped", "error", err)
		return 1
	}
	log.Info("shutdown finished")
	return 0
}
