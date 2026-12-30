package api

import (
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/store"
)

func (a *API) listTools(c *gin.Context) {
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "20"))
	if err != nil || limit < 1 || limit > 100 {
		fail(c, 400, "limit must be between 1 and 100")
		return
	}
	tools, err := a.store.Tools(c.Request.Context(), limit)
	if err != nil {
		fail(c, 500, "could not read the tools")
		return
	}
	c.Header("X-Total-Count", strconv.Itoa(len(tools)))
	c.JSON(200, gin.H{"tools": tools})
}

func (a *API) getTool(c *gin.Context) {
	tool, err := a.store.Tool(c.Request.Context(), c.Param("id"))
	if errors.Is(err, store.ErrNotFound) {
		fail(c, 404, "no such tool")
		return
	}
	if err != nil {
		fail(c, 500, "could not read the tool")
		return
	}
	c.JSON(200, tool)
}

func (a *API) addTool(c *gin.Context) {
	var body struct {
		Title    string `json:"title" binding:"required,max=80"`
		DailyFee int    `json:"dailyFee" binding:"min=0,max=5000"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		fail(c, 400, "title is required, and dailyFee must be between 0 and 5000")
		return
	}
	tool, err := a.store.AddTool(c.Request.Context(), body.Title, body.DailyFee)
	if err != nil {
		fail(c, 500, "could not add the tool")
		return
	}
	c.JSON(http.StatusCreated, tool)
}
