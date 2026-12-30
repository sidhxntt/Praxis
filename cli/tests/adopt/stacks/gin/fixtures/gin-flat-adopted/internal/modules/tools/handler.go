package tools

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	httpx "github.com/acme/toolshed/internal/http"
)

type handler struct {
	service *Service
}

func (h handler) list(c *gin.Context) {
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if err != nil || limit < 1 || limit > 100 {
		httpx.Refuse(c, errLimit)
		return
	}
	tools, err := h.service.List(c.Request.Context(), limit)
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.Header("X-Total-Count", strconv.Itoa(len(tools)))
	c.JSON(http.StatusOK, gin.H{"tools": tools})
}

func (h handler) get(c *gin.Context) {
	tool, err := h.service.Get(c.Request.Context(), c.Param("id"))
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusOK, tool)
}

func (h handler) add(c *gin.Context) {
	var body newTool
	if err := c.ShouldBindJSON(&body); err != nil {
		httpx.Refuse(c, errNewTool)
		return
	}
	tool, err := h.service.Add(c.Request.Context(), body)
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusCreated, tool)
}

// @praxis:handlers
