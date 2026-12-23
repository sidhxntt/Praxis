package httpx

import (
	"context"
	"strings"

	"github.com/gin-gonic/gin"
)

// Principal is the signed-in caller.
type Principal struct {
	ID    string
	Email string
}

// Verifier checks a bearer access token; the auth module implements it, so this layer
// never imports a module.
type Verifier interface {
	VerifyAccess(ctx context.Context, token string) (Principal, error)
}

const principalValueKey = "praxis.principal_value"

// RequireAuth refuses a request without a valid bearer access token with 401
// unauthorized (WWW-Authenticate: Bearer) in the envelope, and makes the principal
// available to the handler (PrincipalOf), the access log and Idempotency-Key scoping.
func RequireAuth(verifier Verifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, found := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		if !found || strings.TrimSpace(token) == "" {
			Fail(c, Unauthorized("A bearer token is required."))
			return
		}
		principal, err := verifier.VerifyAccess(c.Request.Context(), strings.TrimSpace(token))
		if err != nil {
			Fail(c, Unauthorized("The bearer token is invalid, expired or revoked."))
			return
		}
		c.Set(PrincipalKey, principal.ID)
		c.Set(principalValueKey, principal)
		c.Next()
	}
}

// PrincipalOf is the caller RequireAuth admitted; false on a route without it.
func PrincipalOf(c *gin.Context) (Principal, bool) {
	value, ok := c.Get(principalValueKey)
	if !ok {
		return Principal{}, false
	}
	principal, ok := value.(Principal)
	return principal, ok
}
