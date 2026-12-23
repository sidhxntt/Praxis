package httpx

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
)

// auditTrail writes one structured audit event per mutation (compliance-audit), when
// its response finishes: who (the principal, or anonymous), what (method and path),
// the outcome (status) and the request ID. The event satisfies
// ops/compliance/audit-event.schema.json; ship the logs to retained storage
// (AUDIT_RETENTION_DAYS) as ops/compliance/controls.md describes.
func auditTrail(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
		switch c.Request.Method {
		case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		default:
			return
		}
		actor := c.GetString(PrincipalKey)
		if actor == "" {
			actor = "anonymous"
		}
		log.Info("audit event",
			"event_type", "audit.http_mutation",
			"timestamp", time.Now().UTC().Format(time.RFC3339Nano),
			"request_id", RequestID(c),
			"actor", actor,
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"status", c.Writer.Status(),
		)
	}
}
