package httpserver

import (
	"time"

	"github.com/getsentry/sentry-go"
	"github.com/gin-gonic/gin"
)

// sentryRecovery reports a handler panic to Sentry, then re-panics so gin.Recovery still answers
// 500. With SendDefaultPII off the SDK drops cookies and sensitive headers from the event.
func sentryRecovery() gin.HandlerFunc {
	return func(c *gin.Context) {
		hub := sentry.CurrentHub().Clone()
		hub.Scope().SetRequest(c.Request)
		ctx := sentry.SetHubOnContext(c.Request.Context(), hub)
		c.Request = c.Request.WithContext(ctx)
		defer func() {
			if recovered := recover(); recovered != nil {
				hub.RecoverWithContext(ctx, recovered)
				hub.Flush(2 * time.Second)
				panic(recovered)
			}
		}()
		c.Next()
	}
}
