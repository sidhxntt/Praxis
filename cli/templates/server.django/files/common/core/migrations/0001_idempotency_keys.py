"""The idempotency_keys table behind the Idempotency-Key middleware (core.platform.idempotency)."""

from django.db import migrations


class Migration(migrations.Migration):
    initial = True
    dependencies: list[tuple[str, str]] = []

    operations = [
        migrations.RunSQL(
            sql="""
            CREATE TABLE idempotency_keys (
                scope text NOT NULL,
                key text NOT NULL,
                fingerprint text NOT NULL,
                status text NOT NULL,
                response_status integer,
                response_body bytea,
                response_content_type text,
                created_at timestamptz NOT NULL DEFAULT now(),
                locked_until timestamptz,
                expires_at timestamptz NOT NULL,
                PRIMARY KEY (scope, key)
            );
            CREATE INDEX idempotency_keys_expires_at_idx ON idempotency_keys (expires_at);
            """,
            reverse_sql="DROP TABLE idempotency_keys;",
        ),
    ]
