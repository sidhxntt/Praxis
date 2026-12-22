package roles

import (
	"net/http"

	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// handler is transport only.
type handler struct {
	service *Service
}

type rolesResponse struct {
	Roles []string `json:"roles"`
}

func (h handler) admin(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"status": "authorized"})
}

func (h handler) list(c *gin.Context) {
	caller, _ := httpx.PrincipalOf(c)
	roles, err := h.service.List(c.Request.Context(), caller, c.Param("userId"))
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, rolesResponse{Roles: roles})
}

func (h handler) grant(c *gin.Context) {
	roles, err := h.service.Grant(c.Request.Context(), c.Param("userId"), c.Param("role"))
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, rolesResponse{Roles: roles})
}

func (h handler) revoke(c *gin.Context) {
	roles, err := h.service.Revoke(c.Request.Context(), c.Param("userId"), c.Param("role"))
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, rolesResponse{Roles: roles})
}
