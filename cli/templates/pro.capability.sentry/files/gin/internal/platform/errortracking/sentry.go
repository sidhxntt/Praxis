// Package errortracking is the Sentry adapter (sentry): Start initialises the SDK,
// Stop flushes the events still queued. internal/http reports panics and server
// errors through it.
package errortracking

import (
	"context"
	"time"

	"github.com/getsentry/sentry-go"

	"example.com/{{projectName}}/internal/config"
)

// sensitiveHeaders never leave the process, whatever the SDK's defaults.
var sensitiveHeaders = []string{"Authorization", "Cookie", "Set-Cookie", "X-Api-Key"}

// Options are the SDK options the API uses (the runtime probe uses the same).
func Options(cfg config.Sentry) sentry.ClientOptions {
	// The SDK's defaults send no personal data (no cookies, no client IP, no request bodies).
	return sentry.ClientOptions{
		Dsn:              cfg.DSN,
		Environment:      cfg.Environment,
		TracesSampleRate: cfg.TracesSampleRate,
		BeforeSend: func(event *sentry.Event, _ *sentry.EventHint) *sentry.Event {
			if event.Request != nil {
				for _, header := range sensitiveHeaders {
					delete(event.Request.Headers, header)
				}
				event.Request.Cookies = ""
			}
			return event
		},
	}
}

// Sentry is the lifecycle component.
type Sentry struct {
	cfg config.Sentry
}

// New returns the adapter; it does no I/O.
func New(cfg config.Sentry) *Sentry { return &Sentry{cfg: cfg} }

// Name implements lifecycle.Component.
func (s *Sentry) Name() string { return "sentry" }

// Start initialises the SDK; without a DSN it reports nothing.
func (s *Sentry) Start(context.Context) error {
	if s.cfg.DSN == "" {
		return nil
	}
	return sentry.Init(Options(s.cfg))
}

// Stop sends what is still queued.
func (s *Sentry) Stop(ctx context.Context) error {
	timeout := 2 * time.Second
	if deadline, ok := ctx.Deadline(); ok && time.Until(deadline) < timeout {
		timeout = time.Until(deadline)
	}
	sentry.Flush(timeout)
	return nil
}
