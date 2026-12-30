// Package members registers people, signs them in and says who a request is from.
package members

import "github.com/gin-gonic/gin"

// Register mounts the module's routes (cmd/api/routes.go).
func Register(api *gin.RouterGroup, service *Service) {
	h := handler{service: service}
	// @praxis:endpoints
	api.POST("/members", h.register)
	api.POST("/login", h.login)
}
