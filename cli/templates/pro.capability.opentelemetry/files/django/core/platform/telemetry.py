"""Tracing (opentelemetry): spans for every request, exported over OTLP/HTTP to the collector.

``configure_telemetry`` runs once per process before the app is built (config/asgi.py and
config/wsgi.py, at the config anchor), from settings.OTEL_EXPORTER_OTLP_ENDPOINT and
settings.OTEL_SERVICE_NAME. Without an endpoint nothing is exported.
"""

from django.conf import settings
from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.django import DjangoInstrumentor
from opentelemetry.sdk.resources import SERVICE_NAME, Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor

_provider: TracerProvider | None = None


def configure_telemetry() -> None:
    global _provider  # noqa: PLW0603
    endpoint = settings.OTEL_EXPORTER_OTLP_ENDPOINT
    if _provider is not None or not endpoint:
        return
    provider = TracerProvider(resource=Resource.create({SERVICE_NAME: settings.OTEL_SERVICE_NAME}))
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=f"{endpoint.rstrip('/')}/v1/traces")))
    trace.set_tracer_provider(provider)
    DjangoInstrumentor().instrument()
    _provider = provider


class Telemetry:
    """Flushes and stops the exporter at shutdown, so the last spans are sent."""

    name = "telemetry"

    def start(self) -> None:
        configure_telemetry()

    def stop(self) -> None:
        if _provider is not None:
            _provider.shutdown()
