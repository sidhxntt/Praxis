package telemetry

import (
	"context"
	"testing"
)

// Configure merges the SDK's default resource with the service resource. If the two carry
// different semconv schema URLs the merge fails and the API exits at startup.
func TestConfigureBuildsResource(t *testing.T) {
	shutdown, err := Configure(context.Background(), "127.0.0.1:4317", "praxis-test")
	if err != nil {
		t.Fatalf("Configure failed: %v", err)
	}
	if err := shutdown(context.Background()); err != nil {
		t.Logf("shutdown: %v", err)
	}
}
