package loans

import (
	"net/http"

	"github.com/gin-gonic/gin"

	httpx "github.com/acme/toolshed/internal/http"
	"github.com/acme/toolshed/internal/modules/members"
)

const defaultDays = 7

type handler struct {
	service *Service
}

func (h handler) borrow(c *gin.Context) {
	body := struct {
		Days int `json:"days"`
	}{Days: defaultDays}
	if c.Request.ContentLength > 0 {
		if err := c.ShouldBindJSON(&body); err != nil || body.Days < 1 || body.Days > 30 {
			httpx.Refuse(c, errDays)
			return
		}
	}
	loan, err := h.service.Borrow(c.Request.Context(), members.Current(c), c.Param("id"), body.Days)
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusCreated, loan)
}

func (h handler) list(c *gin.Context) {
	loans, err := h.service.List(c.Request.Context(), members.Current(c))
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"loans": loans})
}

func (h handler) giveBack(c *gin.Context) {
	ended, err := h.service.GiveBack(c.Request.Context(), members.Current(c), c.Param("id"))
	if err != nil {
		httpx.Refuse(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": ended.ID, "returnedAt": ended.ReturnedAt, "lateFee": ended.LateFee})
}

// @praxis:handlers
