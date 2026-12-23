-- The foundation's tables. Add a migration for every schema change
-- (npx praxiflow add migration <name>); never edit one that may have been applied.
CREATE TABLE service_metadata (
    key text PRIMARY KEY,
    value text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Idempotency-Key responses (internal/platform/idempotency).
CREATE TABLE idempotency_keys (
    scope text NOT NULL,
    key text NOT NULL,
    fingerprint text NOT NULL,
    status text NOT NULL,
    response_status integer,
    response_body text,
    response_content_type text,
    created_at timestamptz NOT NULL DEFAULT now(),
    locked_until timestamptz,
    expires_at timestamptz NOT NULL,
    PRIMARY KEY (scope, key)
);
CREATE INDEX idempotency_keys_expires_at_idx ON idempotency_keys (expires_at);
