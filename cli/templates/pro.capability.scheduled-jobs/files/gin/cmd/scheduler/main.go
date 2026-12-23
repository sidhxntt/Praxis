// Command scheduler is the composition root of the scheduler process: it enqueues the
// schedules below on the Redis queue, and cmd/worker runs them. Run one scheduler: a
// second one would enqueue every tick twice (asynq.Unique drops the duplicate within
// the window). On SIGTERM or SIGINT it stops and exits 0.
package main

import (
	"context"
	"fmt"
	"os"
	"time"

	"github.com/hibiken/asynq"

	"example.com/{{projectName}}/internal/config"
	"example.com/{{projectName}}/internal/modules/example"
	"example.com/{{projectName}}/internal/platform/heartbeat"
	"example.com/{{projectName}}/internal/platform/logger"
	"example.com/{{projectName}}/internal/platform/queue"
	// @praxis:imports
)

const processName = "scheduler"

// schedule is one recurring task: a cron spec (five fields, UTC) or "@every <duration>".
type schedule struct {
	Spec    string
	Task    func() (*asynq.Task, error)
	Options []asynq.Option
}

func schedules() []schedule {
	return []schedule{
		{Spec: "@every 5m", Task: func() (*asynq.Task, error) {
			return example.NewProcessTask(example.ProcessPayload{ResourceID: "scheduled-example"})
		}, Options: []asynq.Option{asynq.Unique(4 * time.Minute)}},
		// @praxis:schedules
	}
}

func main() {
	// `scheduler healthcheck` is the container HEALTHCHECK: the heartbeat must be fresh.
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
	log := logger.New(os.Stdout, cfg.Log.Level, "{{projectName}}-scheduler")
	option, err := queue.RedisOption(cfg.Redis)
	if err != nil {
		log.Error("startup failed", "error", err)
		return 1
	}
	scheduler := asynq.NewScheduler(option, &asynq.SchedulerOpts{Location: time.UTC, Logger: queue.Logger(log)})
	for _, entry := range schedules() {
		task, err := entry.Task()
		if err != nil {
			log.Error("startup failed", "schedule", entry.Spec, "error", err)
			return 1
		}
		if _, err := scheduler.Register(entry.Spec, task, entry.Options...); err != nil {
			log.Error("startup failed", "schedule", entry.Spec, "error", err)
			return 1
		}
	}
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	go heartbeat.Run(ctx, processName)
	log.Info("started", "schedules", len(schedules()))
	// Run returns after SIGTERM or SIGINT.
	if err := scheduler.Run(); err != nil {
		log.Error("scheduler stopped", "error", err)
		return 1
	}
	log.Info("shutdown finished")
	return 0
}
