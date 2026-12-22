package httpx

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
)

// securityHeaders sets the headers Helmet sets for a JSON API, tightened: no
// framing at all, no referrer, a content security policy that loads nothing, and
// HSTS in production only (a development server on http://localhost must not pin
// HTTPS in the browser). The values match the Express stack's.
func securityHeaders(production bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.Writer.Header()
		header.Set("Content-Security-Policy", "default-src 'none';frame-ancestors 'none';base-uri 'none';form-action 'none'")
		header.Set("Cross-Origin-Opener-Policy", "same-origin")
		header.Set("Cross-Origin-Resource-Policy", "same-site")
		header.Set("Origin-Agent-Cluster", "?1")
		header.Set("Referrer-Policy", "no-referrer")
		header.Set("X-Content-Type-Options", "nosniff")
		header.Set("X-DNS-Prefetch-Control", "off")
		header.Set("X-Download-Options", "noopen")
		header.Set("X-Frame-Options", "DENY")
		header.Set("X-Permitted-Cross-Domain-Policies", "none")
		header.Set("X-XSS-Protection", "0")
		if production {
			header.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		c.Next()
	}
}

var (
	corsMethods        = "GET,HEAD,POST,PUT,PATCH,DELETE"
	corsAllowedHeaders = "Authorization,Content-Type,Idempotency-Key,X-Request-ID"
	corsExposedHeaders = "X-Request-ID,Idempotent-Replayed,RateLimit,RateLimit-Policy,Retry-After"
)

// cors allows the browser origins in CORS_ORIGIN. An empty list sends no CORS
// headers, so only same-origin callers work. "*" is accepted outside production
// only (internal/config refuses it in production).
func cors(origins []string) gin.HandlerFunc {
	wildcard := false
	allowed := map[string]bool{}
	for _, origin := range origins {
		if origin == "*" {
			wildcard = true
		}
		allowed[origin] = true
	}
	return func(c *gin.Context) {
		origin := c.GetHeader("Origin")
		if origin == "" || len(allowed) == 0 {
			c.Next()
			return
		}
		header := c.Writer.Header()
		header.Add("Vary", "Origin")
		if !wildcard && !allowed[strings.ToLower(origin)] {
			c.Next()
			return
		}
		if wildcard {
			header.Set("Access-Control-Allow-Origin", "*")
		} else {
			header.Set("Access-Control-Allow-Origin", origin)
		}
		header.Set("Access-Control-Expose-Headers", corsExposedHeaders)
		if c.Request.Method == http.MethodOptions && c.GetHeader("Access-Control-Request-Method") != "" {
			header.Set("Access-Control-Allow-Methods", corsMethods)
			header.Set("Access-Control-Allow-Headers", corsAllowedHeaders)
			header.Set("Access-Control-Max-Age", "600")
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}
