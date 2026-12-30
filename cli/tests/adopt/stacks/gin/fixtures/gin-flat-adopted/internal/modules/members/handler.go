package members

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	httpx "github.com/acme/toolshed/internal/http"
)

type handler struct {
	service *Service
}

func (h handler) register(c *gin.Context) {
	var body credentials
	if err := c.ShouldBindJSON(&body); err != nil {
		httpx.Refuse(c, errCredentials)
		return
	}
	member, err := h.service.Register(c.Request.Context(), body)
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusCreated, member)
}

func (h handler) login(c *gin.Context) {
	var body credentials
	if err := c.ShouldBindJSON(&body); err != nil {
		httpx.Refuse(c, errCredentials)
		return
	}
	token, member, err := h.service.Login(c.Request.Context(), body)
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "member": member})
}

// SignedIn puts the member of the bearer token in the context.
func SignedIn(service *Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		if !ok || token == "" {
			httpx.Refuse(c, errSignIn)
			return
		}
		member, err := service.BySession(c.Request.Context(), token)
		if err != nil {
			httpx.Refuse(c, errSignIn)
			return
		}
		c.Set("member", member)
		c.Next()
	}
}

// RequireRole refuses members without this role. It stands after SignedIn.
func RequireRole(role string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if Current(c).Role != role {
			httpx.Refuse(c, &httpx.Refusal{Status: http.StatusForbidden, Message: "only for an " + role})
			return
		}
		c.Next()
	}
}

// Current is the member SignedIn found.
func Current(c *gin.Context) Member { return c.MustGet("member").(Member) }

// @praxis:handlers
