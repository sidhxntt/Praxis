// Package notifications queues email for the worker to send (email-tasks). Other
// modules call EnqueueEmail; cmd/worker routes TypeSendEmail to SendEmailHandler.
package notifications

import (
	"context"
	"encoding/json"
	"fmt"
	"net/mail"
	"time"

	"github.com/hibiken/asynq"
)

// Enqueuer is what this module needs from the job queue (internal/platform/queue).
type Enqueuer interface {
	Enqueue(ctx context.Context, task *asynq.Task, options ...asynq.Option) (*asynq.TaskInfo, error)
}

// Sender is what the job needs from the mailer (internal/platform/mailer).
type Sender interface {
	Send(ctx context.Context, to, subject, body string) error
}

// TypeSendEmail is the task type cmd/worker routes to SendEmailHandler.
const TypeSendEmail = "notifications.send_email"

// EmailPayload is one message.
type EmailPayload struct {
	To      string `json:"to"`
	Subject string `json:"subject"`
	Body    string `json:"body"`
}

func (p EmailPayload) validate() error {
	if _, err := mail.ParseAddress(p.To); err != nil {
		return fmt.Errorf("the recipient %q is not an email address", p.To)
	}
	if p.Subject == "" {
		return fmt.Errorf("the subject is required")
	}
	return nil
}

// EnqueueEmail queues a message; an invalid one is refused here rather than by the worker.
func EnqueueEmail(ctx context.Context, queue Enqueuer, payload EmailPayload) (*asynq.TaskInfo, error) {
	if err := payload.validate(); err != nil {
		return nil, err
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	return queue.Enqueue(ctx, asynq.NewTask(TypeSendEmail, encoded), asynq.MaxRetry(5), asynq.Timeout(time.Minute))
}

// SendEmailHandler sends each queued message with sender; an invalid payload is not retried.
func SendEmailHandler(sender Sender) asynq.HandlerFunc {
	return func(ctx context.Context, task *asynq.Task) error {
		var payload EmailPayload
		if err := json.Unmarshal(task.Payload(), &payload); err != nil {
			return fmt.Errorf("decode %s: %w: %w", TypeSendEmail, asynq.SkipRetry, err)
		}
		if err := payload.validate(); err != nil {
			return fmt.Errorf("%w: %w", err, asynq.SkipRetry)
		}
		return sender.Send(ctx, payload.To, payload.Subject, payload.Body)
	}
}
