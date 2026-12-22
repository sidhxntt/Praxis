// Package logger is the structured JSON logger (log/slog). Every line a request
// produces carries its request_id; values under sensitive keys are redacted.
package logger

import (
	"context"
	"io"
	"log/slog"
	"strings"
)

// Redacted replaces the value of every sensitive attribute.
const Redacted = "[redacted]"

// sensitive are attribute keys (lower-cased, any group) whose values are never written.
var sensitive = []string{"authorization", "cookie", "set-cookie", "password", "secret", "token", "api_key", "apikey", "private_key"}

// New writes JSON lines to w at level, with the service name on every line.
func New(w io.Writer, level slog.Leveler, service string) *slog.Logger {
	handler := slog.NewJSONHandler(w, &slog.HandlerOptions{Level: level, ReplaceAttr: redact})
	return slog.New(handler).With("service", service)
}

func redact(_ []string, attr slog.Attr) slog.Attr {
	key := strings.ToLower(attr.Key)
	for _, word := range sensitive {
		if strings.Contains(key, word) {
			return slog.String(attr.Key, Redacted)
		}
	}
	return attr
}

type contextKey struct{}

// WithContext returns ctx carrying log; From returns it.
func WithContext(ctx context.Context, log *slog.Logger) context.Context {
	return context.WithValue(ctx, contextKey{}, log)
}

// From returns the request's logger (with its request_id), or fallback outside a request.
func From(ctx context.Context, fallback *slog.Logger) *slog.Logger {
	if log, ok := ctx.Value(contextKey{}).(*slog.Logger); ok {
		return log
	}
	return fallback
}
