package auth

import (
	"net/http"

	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// handler is transport only: bind and validate, call the service, map the result.
type handler struct {
	service *Service
}

func (h handler) register(c *gin.Context) {
	var body credentials
	if err := httpx.BindJSON(c, &body); err != nil {
		httpx.Fail(c, err)
		return
	}
	session, err := h.service.Register(c.Request.Context(), body.Email, body.Password)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusCreated, toSession(session))
}

func (h handler) login(c *gin.Context) {
	var body credentials
	if err := httpx.BindJSON(c, &body); err != nil {
		httpx.Fail(c, err)
		return
	}
	session, err := h.service.Login(c.Request.Context(), body.Email, body.Password)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, toSession(session))
}

func (h handler) me(c *gin.Context) {
	principal, _ := httpx.PrincipalOf(c)
	account, err := h.service.Me(c.Request.Context(), principal)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, meResponse{User: userResponse(account)})
}

func (h handler) refresh(c *gin.Context) {
	var body refreshRequest
	if err := httpx.BindJSON(c, &body); err != nil {
		httpx.Fail(c, err)
		return
	}
	pair, err := h.service.Refresh(c.Request.Context(), body.Refresh)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, pairResponse(pair))
}

func (h handler) revoke(c *gin.Context) {
	var body refreshRequest
	if err := httpx.BindJSON(c, &body); err != nil {
		httpx.Fail(c, err)
		return
	}
	if err := h.service.Revoke(c.Request.Context(), body.Refresh); err != nil {
		httpx.Fail(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}
