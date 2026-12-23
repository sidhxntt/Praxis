// Package auth is sign-up and sign-in with the API's own JWTs (jwt-auth):
//
//	POST /api/v1/auth/register        201 {user, token, refresh}
//	POST /api/v1/auth/login           200 {user, token, refresh}
//	POST /api/v1/auth/token/refresh   200 {access, refresh}   (a refresh token works once)
//	POST /api/v1/auth/token/revoke    204                     (sign out)
//	GET  /api/v1/me                   200 {user}              (Authorization: Bearer <token>)
//
// Routes under /api/v1/auth also get the stricter AUTH_RATE_LIMIT_* limit. /api/v1/me is
// outside it, so a frontend is not throttled. Other modules protect their routes with
// httpx.RequireAuth(service), which this module's Service implements.
package auth

import (
	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// Register mounts the module's routes under /api/v1 (cmd/api/routes.go).
func Register(api *gin.RouterGroup, service *Service) {
	h := handler{service: service}
	api.POST("/auth/register", h.register)
	api.POST("/auth/login", h.login)
	api.POST("/auth/token/refresh", h.refresh)
	api.POST("/auth/token/revoke", h.revoke)
	api.GET("/me", httpx.RequireAuth(service), h.me)
}
