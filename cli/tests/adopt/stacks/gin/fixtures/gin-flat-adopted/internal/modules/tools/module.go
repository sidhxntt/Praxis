// Package tools is what the shed lends.
package tools

import "github.com/gin-gonic/gin"

// Register mounts the module's routes (cmd/api/routes.go). signedIn and admin stand before them.
func Register(api *gin.RouterGroup, service *Service, signedIn, admin gin.HandlerFunc) {
	h := handler{service: service}
	// @praxis:endpoints
	api.GET("/tools", signedIn, h.list)
	api.GET("/tools/:id", signedIn, h.get)
	api.POST("/tools", signedIn, admin, h.add)
}
