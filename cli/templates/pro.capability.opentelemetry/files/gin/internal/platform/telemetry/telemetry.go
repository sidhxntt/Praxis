// Package telemetry is the OpenTelemetry adapter (opentelemetry): Start installs a
// tracer provider that batches spans to the OTLP/HTTP collector, Stop flushes them.
// internal/http traces every request (otelgin).
package telemetry

import (
	"context"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracehttp"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	semconv "go.opentelemetry.io/otel/semconv/v1.37.0"

	"example.com/{{projectName}}/internal/config"
)

// Telemetry is the lifecycle component.
type Telemetry struct {
	cfg      config.Telemetry
	provider *sdktrace.TracerProvider
}

// New returns the adapter; it does no I/O.
func New(cfg config.Telemetry) *Telemetry { return &Telemetry{cfg: cfg} }

// Name implements lifecycle.Component.
func (t *Telemetry) Name() string { return "telemetry" }

// Start installs the tracer provider; without an endpoint it traces nothing.
func (t *Telemetry) Start(ctx context.Context) error {
	if t.cfg.Endpoint == "" {
		return nil
	}
	exporter, err := otlptracehttp.New(ctx, otlptracehttp.WithEndpointURL(t.cfg.Endpoint+"/v1/traces"))
	if err != nil {
		return err
	}
	// Schemaless: resource.Default() carries the SDK's own semconv schema URL, and merging it
	// with a resource pinned to a different schema version fails at startup.
	resources, err := resource.Merge(resource.Default(), resource.NewSchemaless(semconv.ServiceName(t.cfg.ServiceName)))
	if err != nil {
		return err
	}
	t.provider = sdktrace.NewTracerProvider(sdktrace.WithBatcher(exporter), sdktrace.WithResource(resources))
	otel.SetTracerProvider(t.provider)
	return nil
}

// Stop flushes the spans still queued.
func (t *Telemetry) Stop(ctx context.Context) error {
	if t.provider == nil {
		return nil
	}
	return t.provider.Shutdown(ctx)
}
