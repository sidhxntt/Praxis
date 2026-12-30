// Package loans is who has which tool, until when, and what a late one costs.
package loans

import "github.com/gin-gonic/gin"

// Register mounts the module's routes (cmd/api/routes.go). signedIn stands before them.
func Register(api *gin.RouterGroup, service *Service, signedIn gin.HandlerFunc) {
	h := handler{service: service}
	// @praxis:endpoints
	api.POST("/tools/:id/loans", signedIn, h.borrow)
	api.GET("/loans", signedIn, h.list)
	api.POST("/loans/:id/return", signedIn, h.giveBack)
}
