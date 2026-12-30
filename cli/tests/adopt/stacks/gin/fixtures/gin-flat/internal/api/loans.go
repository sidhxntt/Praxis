package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/fees"
	"github.com/acme/toolshed/internal/store"
)

const (
	maxOpenLoans = 3
	defaultDays  = 7
)

// borrow lends a tool: at most three at a time, for one to thirty days.
func (a *API) borrow(c *gin.Context) {
	member := current(c)
	body := struct {
		Days int `json:"days"`
	}{Days: defaultDays}
	if c.Request.ContentLength > 0 {
		if err := c.ShouldBindJSON(&body); err != nil || body.Days < 1 || body.Days > 30 {
			fail(c, 400, "days must be between 1 and 30")
			return
		}
	}
	tool, err := a.store.Tool(c.Request.Context(), c.Param("id"))
	if errors.Is(err, store.ErrNotFound) {
		fail(c, 404, "no such tool")
		return
	}
	if err != nil {
		fail(c, 500, "could not read the tool")
		return
	}
	if tool.Lent {
		fail(c, http.StatusConflict, "this tool is lent")
		return
	}
	open, err := a.store.OpenLoans(c.Request.Context(), member.ID)
	if err != nil {
		fail(c, 500, "could not read the loans")
		return
	}
	if open >= maxOpenLoans && member.Role != "admin" {
		fail(c, http.StatusForbidden, "give a tool back first")
		return
	}
	loan, err := a.store.AddLoan(c.Request.Context(), tool.ID, member.ID, time.Now().AddDate(0, 0, body.Days))
	if err != nil {
		fail(c, 500, "could not lend the tool")
		return
	}
	c.JSON(http.StatusCreated, loan)
}

func (a *API) listLoans(c *gin.Context) {
	member := current(c)
	owner := member.ID
	if member.Role == "admin" {
		owner = ""
	}
	loans, err := a.store.Loans(c.Request.Context(), owner)
	if err != nil {
		fail(c, 500, "could not read the loans")
		return
	}
	c.JSON(200, gin.H{"loans": loans})
}

// giveBack ends a loan. Another member's loan is not found, so nobody learns that it exists.
func (a *API) giveBack(c *gin.Context) {
	member := current(c)
	loan, err := a.store.Loan(c.Request.Context(), c.Param("id"))
	if err != nil || (loan.MemberID != member.ID && member.Role != "admin") {
		fail(c, 404, "no such loan")
		return
	}
	if loan.ReturnedAt != nil {
		fail(c, http.StatusConflict, "this loan has ended")
		return
	}
	tool, err := a.store.Tool(c.Request.Context(), loan.ToolID)
	if err != nil {
		fail(c, 500, "could not read the tool")
		return
	}
	now := time.Now()
	fee := fees.Late(loan.DueAt, now, tool.DailyFee)
	if err := a.store.EndLoan(c.Request.Context(), loan.ID, now, fee); err != nil {
		fail(c, 500, "could not end the loan")
		return
	}
	c.JSON(200, gin.H{"id": loan.ID, "returnedAt": now.UTC(), "lateFee": fee})
}
