from django.test import override_settings

from core.platform import events

KAFKA = {
    "brokers": "broker:9092",
    "topic": "t",
    "group_id": "g",
    "client_id": "c",
    "username": "",
    "password": "",
    "tls": False,
}


def test_plain_and_sasl_configuration() -> None:
    with override_settings(KAFKA=KAFKA):
        assert events._configuration() == {"bootstrap.servers": "broker:9092", "client.id": "c"}
    with override_settings(KAFKA=KAFKA | {"username": "u", "password": "p", "tls": True}):
        assert events._configuration()["security.protocol"] == "SASL_SSL"
