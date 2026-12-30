package api

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/store"
)

// API holds what the handlers need.
type API struct {
	store *store.Store
	admin string
}

// NewRouter registers every route.
func NewRouter(s *store.Store, admin string) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	a := &API{store: s, admin: admin}
	r := gin.New()
	r.Use(gin.Recovery())
	r.GET("/healthz", func(c *gin.Context) { c.String(http.StatusOK, "ok") })

	open := r.Group("/api")
	open.POST("/members", a.register)
	open.POST("/login", a.login)

	members := r.Group("/api", a.signedIn)
	members.GET("/tools", a.listTools)
	members.GET("/tools/:id", a.getTool)
	members.POST("/tools", requireRole("admin"), a.addTool)
	members.POST("/tools/:id/loans", a.borrow)
	members.GET("/loans", a.listLoans)
	members.POST("/loans/:id/return", a.giveBack)
	return r
}

func fail(c *gin.Context, status int, message string) {
	c.AbortWithStatusJSON(status, gin.H{"error": message})
}
