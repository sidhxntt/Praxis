// Package example is a feature module that owns a background job (spec 5.2: jobs are
// module-owned). Copy its shape for your own jobs, or add one with
// `npx praxiflow add job <module> <name>`.
package example

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/hibiken/asynq"
)

// Enqueuer is what this module needs from the job queue (internal/platform/queue).
type Enqueuer interface {
	Enqueue(ctx context.Context, task *asynq.Task, options ...asynq.Option) (*asynq.TaskInfo, error)
}

// TypeProcess is the example job's task type; cmd/worker routes it to HandleProcess.
const TypeProcess = "example.process"

// ProcessPayload is the example job's input.
type ProcessPayload struct {
	ResourceID string `json:"resource_id"`
}

// NewProcessTask encodes the payload as a task.
func NewProcessTask(payload ProcessPayload) (*asynq.Task, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("encode %s: %w", TypeProcess, err)
	}
	return asynq.NewTask(TypeProcess, encoded), nil
}

// EnqueueProcess queues the example job: five retries, a five-minute timeout, and
// no duplicate of the same payload within five minutes.
func EnqueueProcess(ctx context.Context, queue Enqueuer, payload ProcessPayload) (*asynq.TaskInfo, error) {
	task, err := NewProcessTask(payload)
	if err != nil {
		return nil, err
	}
	return queue.Enqueue(ctx, task, asynq.MaxRetry(5), asynq.Timeout(5*time.Minute), asynq.Unique(5*time.Minute))
}

// HandleProcess runs the example job. An invalid payload is not retried.
func HandleProcess(_ context.Context, task *asynq.Task) error {
	var payload ProcessPayload
	if err := json.Unmarshal(task.Payload(), &payload); err != nil {
		return fmt.Errorf("decode %s: %w: %w", TypeProcess, asynq.SkipRetry, err)
	}
	if payload.ResourceID == "" {
		return fmt.Errorf("resource_id is required: %w", asynq.SkipRetry)
	}
	return nil
}

// @praxis:jobs
