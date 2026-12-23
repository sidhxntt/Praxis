# Compliance audit operations

This scaffold records an audit event for every state-changing HTTP request (POST, PUT, PATCH, DELETE), whatever its outcome, without request bodies, query strings, authorization headers, cookies, or credentials. Route paths may contain identifiers; review route design against your data-classification policy.

Each event (`audit-event.schema.json`, shared with the Django and Go services) is written twice:

- as a row in the `audit_events` table (`prisma/schema.prisma`, model `AuditEvent`), which refuses `UPDATE` through a database trigger, so a stored event cannot be rewritten by the application;
- as a structured log line (`"msg": "audit event"`), so it reaches your log platform (the elk capability ships it to Elasticsearch).

## Control mapping

- SOC 2 CC6/CC7: authenticated actor, request correlation, action, resource path, result, and timestamp.
- ISO 27001 A.8.15: centralized, access-controlled audit logging and monitoring.
- GDPR security/accountability: data-minimized events and documented retention/deletion controls.

Set `AUDIT_RETENTION_DAYS` to the approved retention period (365 days by default; production refuses less than 90). The API deletes rows past it at startup and every hour. The database role the API uses can still delete rows, so for tamper evidence beyond the trigger: grant the API role only `INSERT`, `SELECT` and `DELETE` on `audit_events`, ship the log lines to immutable/WORM storage, encrypt and restrict access to both, alert when the pipeline fails, and keep clocks synchronised. Test restoration and evidence export quarterly.

Application audit events are evidence inputs, not automatic certification. Complete a threat model, access review, incident-response exercise, vendor assessment, and jurisdiction-specific legal review.
