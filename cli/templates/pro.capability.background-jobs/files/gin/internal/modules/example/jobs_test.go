package example

import (
	"context"
	"errors"
	"testing"

	"github.com/hibiken/asynq"
)

type recordingQueue struct{ tasks []*asynq.Task }

func (q *recordingQueue) Enqueue(_ context.Context, task *asynq.Task, _ ...asynq.Option) (*asynq.TaskInfo, error) {
	q.tasks = append(q.tasks, task)
	return &asynq.TaskInfo{ID: "1", Queue: "default", Type: task.Type()}, nil
}

func TestEnqueueProcessQueuesTheTask(t *testing.T) {
	queue := &recordingQueue{}
	if _, err := EnqueueProcess(context.Background(), queue, ProcessPayload{ResourceID: "r1"}); err != nil {
		t.Fatal(err)
	}
	if len(queue.tasks) != 1 || queue.tasks[0].Type() != TypeProcess {
		t.Fatalf("tasks = %v", queue.tasks)
	}
	if err := HandleProcess(context.Background(), queue.tasks[0]); err != nil {
		t.Errorf("a valid task failed: %v", err)
	}
}

func TestHandleProcessRejectsAnInvalidPayloadWithoutRetrying(t *testing.T) {
	task, err := NewProcessTask(ProcessPayload{})
	if err != nil {
		t.Fatal(err)
	}
	if err := HandleProcess(context.Background(), task); !errors.Is(err, asynq.SkipRetry) {
		t.Errorf("err = %v, want SkipRetry", err)
	}
}
