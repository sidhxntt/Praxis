package httpx

import (
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/gin-gonic/gin"
)

// errorReporting sends a handler panic, and every 5xx a handler failed with, to Sentry
// (sentry), then lets the recovery and error middleware answer in the envelope. The
// SDK's BeforeSend (internal/platform/errortracking) drops tokens and cookies.
func errorReporting() gin.HandlerFunc {
	return func(c *gin.Context) {
		hub := sentry.CurrentHub().Clone()
		hub.Scope().SetRequest(c.Request)
		hub.Scope().SetTag("request_id", RequestID(c))
		c.Request = c.Request.WithContext(sentry.SetHubOnContext(c.Request.Context(), hub))
		defer func() {
			if recovered := recover(); recovered != nil {
				hub.RecoverWithContext(c.Request.Context(), recovered)
				hub.Flush(2 * time.Second)
				panic(recovered)
			}
		}()
		c.Next()
		if last := c.Errors.Last(); last != nil && toError(last.Err, false).Status >= 500 {
			hub.CaptureException(last.Err)
		}
	}
}
