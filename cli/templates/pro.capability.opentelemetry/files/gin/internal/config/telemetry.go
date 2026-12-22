package config

import (
	"net/url"
	"strings"
)

// Telemetry is OpenTelemetry tracing (opentelemetry): spans go to an OTLP/HTTP
// collector. An empty endpoint traces nothing, which production refuses.
type Telemetry struct {
	Endpoint    string
	ServiceName string
}

func (r *reader) telemetry(production bool) Telemetry {
	telemetry := Telemetry{
		Endpoint:    strings.TrimSuffix(r.String("OTEL_EXPORTER_OTLP_ENDPOINT", ""), "/"),
		ServiceName: r.String("OTEL_SERVICE_NAME", "{{projectName}}"),
	}
	if telemetry.Endpoint == "" {
		if production {
			r.fail("OTEL_EXPORTER_OTLP_ENDPOINT", "is required in production")
		}
		return telemetry
	}
	if parsed, err := url.Parse(telemetry.Endpoint); err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		r.fail("OTEL_EXPORTER_OTLP_ENDPOINT", "must be an http(s) URL such as http://localhost:4318")
	}
	return telemetry
}
