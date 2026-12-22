package telemetry

import (
	"context"
	"testing"
	"time"

	"example.com/{{projectName}}/internal/config"
)

// Start merges the SDK's default resource with the service resource. If the two carried
// different semconv schema URLs the merge would fail and the API would exit at startup.
func TestStartBuildsTheResource(t *testing.T) {
	adapter := New(config.Telemetry{Endpoint: "http://127.0.0.1:1", ServiceName: "praxis-test"})
	if err := adapter.Start(context.Background()); err != nil {
		t.Fatalf("Start failed: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = adapter.Stop(ctx)
}

func TestWithoutAnEndpointNothingIsTraced(t *testing.T) {
	adapter := New(config.Telemetry{})
	if err := adapter.Start(context.Background()); err != nil || adapter.provider != nil {
		t.Errorf("start = %v, provider = %v", err, adapter.provider)
	}
}
