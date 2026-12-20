package httpserver

import (
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// A caller-supplied request ID is echoed and logged, so only short, plain tokens are kept.
var requestIDPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,128}$`)

func newRequestID() string {
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return time.Now().UTC().Format("20060102T150405.000000000")
	}
	return hex.EncodeToString(random)
}

func requestContext(log *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		requestID := c.GetHeader("X-Request-ID")
		if !requestIDPattern.MatchString(requestID) {
			requestID = newRequestID()
		}
		c.Header("X-Request-ID", requestID)
		// Bound request bodies (2 MiB, matching nginx and the Django stack) so a client cannot make
		// a JSON binding read an unbounded body into memory.
		c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 2<<20)
		started := time.Now()
		c.Next()
		log.Info("http request",
			"request_id", requestID,
			"method", c.Request.Method,
			"path", c.Request.URL.Path,
			"status", c.Writer.Status(),
			"duration_ms", time.Since(started).Milliseconds(),
		)
		if strings.HasPrefix(c.Request.URL.Path, "/api/v1/auth/") &&
			(c.Writer.Status() == 401 || c.Writer.Status() == 403) {
			log.Warn("authentication rejected",
				"event_type", "security.auth_failure",
				"request_id", requestID,
				"method", c.Request.Method,
				"path", c.Request.URL.Path,
				"status", c.Writer.Status(),
			)
		}
	}
}
