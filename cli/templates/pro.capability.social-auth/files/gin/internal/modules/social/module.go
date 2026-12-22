// Package social is social sign-in (social-auth) with GitHub and Google, OAuth 2 with
// PKCE (S256) and a server-generated state:
//
//	GET /api/v1/auth/social/{provider}            302 to the provider's consent page
//	GET /api/v1/auth/social/{provider}/callback   200 {provider, subject, email}
//
// A provider is enabled when its client ID and secret are both set. The callback
// answers who signed in; link it to an account (or issue the API's tokens) in the
// service. Errors: 401 social_sign_in_failed, 404 unknown_provider, 502 provider_unavailable.
package social

import "github.com/gin-gonic/gin"

// Register mounts the module's routes under /api/v1 (cmd/api/routes.go).
func Register(api *gin.RouterGroup, service *Service) {
	h := handler{service: service, secure: service.cfg.SecureCookie}
	api.GET("/auth/social/:provider", h.start)
	api.GET("/auth/social/:provider/callback", h.callback)
}
