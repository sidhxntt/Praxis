// Package queue is the job queue adapter (background-jobs): asynq on Redis. The API
// enqueues through it; cmd/worker runs the handlers the modules define in their
// jobs.go files.
package queue

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/hibiken/asynq"

	"example.com/{{projectName}}/internal/config"
)

// RedisOption is how asynq reaches Redis (REDIS_URL).
func RedisOption(cfg config.Redis) (asynq.RedisConnOpt, error) {
	option, err := asynq.ParseRedisURI(cfg.URL)
	if err != nil {
		return nil, fmt.Errorf("parse REDIS_URL for the job queue: %w", err)
	}
	return option, nil
}

// Queue is the producer side. New does no I/O; Start verifies Redis answers.
type Queue struct {
	client *asynq.Client
}

// New builds the producer from the typed config.
func New(cfg config.Redis) (*Queue, error) {
	option, err := RedisOption(cfg)
	if err != nil {
		return nil, err
	}
	return &Queue{client: asynq.NewClient(option)}, nil
}

// Name implements lifecycle.Component.
func (q *Queue) Name() string { return "queue" }

// Start verifies that the queue's Redis answers.
func (q *Queue) Start(context.Context) error { return q.client.Ping() }

// Stop closes the producer.
func (q *Queue) Stop(context.Context) error { return q.client.Close() }

// Check is the readiness check.
func (q *Queue) Check(context.Context) error { return q.client.Ping() }

// Enqueue adds a task; modules call it through their own Enqueuer interface.
func (q *Queue) Enqueue(ctx context.Context, task *asynq.Task, options ...asynq.Option) (*asynq.TaskInfo, error) {
	return q.client.EnqueueContext(ctx, task, options...)
}

// Logger adapts slog to asynq's logger, so the worker and scheduler log JSON lines.
func Logger(log *slog.Logger) asynq.Logger { return asynqLogger{log: log} }

type asynqLogger struct{ log *slog.Logger }

func (l asynqLogger) Debug(args ...any) { l.log.Debug(fmt.Sprint(args...)) }
func (l asynqLogger) Info(args ...any)  { l.log.Info(fmt.Sprint(args...)) }
func (l asynqLogger) Warn(args ...any)  { l.log.Warn(fmt.Sprint(args...)) }
func (l asynqLogger) Error(args ...any) { l.log.Error(fmt.Sprint(args...)) }
func (l asynqLogger) Fatal(args ...any) { l.log.Error(fmt.Sprint(args...)) }
