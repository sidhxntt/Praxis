package notifications

import (
	"context"
	"errors"
	"testing"

	"github.com/hibiken/asynq"
)

type queueStub struct{ task *asynq.Task }

func (q *queueStub) Enqueue(_ context.Context, task *asynq.Task, _ ...asynq.Option) (*asynq.TaskInfo, error) {
	q.task = task
	return &asynq.TaskInfo{ID: "1"}, nil
}

type senderStub struct{ to, subject string }

func (s *senderStub) Send(_ context.Context, to, subject, _ string) error {
	s.to, s.subject = to, subject
	return nil
}

func TestAQueuedEmailIsSent(t *testing.T) {
	queue := &queueStub{}
	if _, err := EnqueueEmail(context.Background(), queue, EmailPayload{To: "user@example.com", Subject: "Hello", Body: "Hi"}); err != nil {
		t.Fatal(err)
	}
	sender := &senderStub{}
	if err := SendEmailHandler(sender)(context.Background(), queue.task); err != nil {
		t.Fatal(err)
	}
	if sender.to != "user@example.com" || sender.subject != "Hello" {
		t.Errorf("sent %+v", sender)
	}
}

func TestInvalidEmailIsRefused(t *testing.T) {
	if _, err := EnqueueEmail(context.Background(), &queueStub{}, EmailPayload{To: "not an address", Subject: "x"}); err == nil {
		t.Error("an invalid recipient was queued")
	}
	err := SendEmailHandler(&senderStub{})(context.Background(), asynq.NewTask(TypeSendEmail, []byte(`{"to":"x"}`)))
	if !errors.Is(err, asynq.SkipRetry) {
		t.Errorf("err = %v, want SkipRetry", err)
	}
}
