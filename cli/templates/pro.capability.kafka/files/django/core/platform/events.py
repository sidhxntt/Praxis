"""The Kafka adapter (kafka): publish an event, or iterate over the topic's events.

The brokers, topic, group and credentials are settings.KAFKA (config/settings/base.py, from
KAFKA_BROKERS, KAFKA_TOPIC, KAFKA_GROUP_ID, KAFKA_USERNAME, KAFKA_PASSWORD and KAFKA_TLS).
"""

import json
from collections.abc import Iterator
from typing import Any

from confluent_kafka import Consumer, KafkaError, Producer
from django.conf import settings


def _configuration() -> dict[str, object]:
    kafka = settings.KAFKA
    configuration: dict[str, object] = {"bootstrap.servers": kafka["brokers"], "client.id": kafka["client_id"]}
    if kafka["username"]:
        configuration.update(
            {
                "security.protocol": "SASL_SSL" if kafka["tls"] else "SASL_PLAINTEXT",
                "sasl.mechanism": "PLAIN",
                "sasl.username": kafka["username"],
                "sasl.password": kafka["password"],
            }
        )
    elif kafka["tls"]:
        configuration["security.protocol"] = "SSL"
    return configuration


def publish_event(key: str, payload: dict[str, Any]) -> None:
    producer = Producer(_configuration())
    producer.produce(
        settings.KAFKA["topic"],
        key=key.encode(),
        value=json.dumps(payload, separators=(",", ":")).encode(),
    )
    remaining = producer.flush(10)
    if remaining:
        raise RuntimeError(f"{remaining} Kafka event(s) were not delivered")


def consume_events() -> Iterator[dict[str, Any]]:
    """Yields each event of the topic, committing it after the caller has handled it."""
    configuration = _configuration() | {
        "group.id": settings.KAFKA["group_id"],
        "enable.auto.commit": False,
        "auto.offset.reset": "earliest",
    }
    consumer = Consumer(configuration)
    consumer.subscribe([settings.KAFKA["topic"]])
    try:
        while True:
            message = consumer.poll(1.0)
            if message is None:
                continue
            if message.error():
                if message.error().code() != KafkaError._PARTITION_EOF:
                    raise RuntimeError(str(message.error()))
                continue
            yield json.loads(message.value())
            consumer.commit(message=message, asynchronous=False)
    finally:
        consumer.close()
