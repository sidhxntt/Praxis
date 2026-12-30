package api

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/store"
)

type credentials struct {
	Name string `json:"name" binding:"required,max=40"`
	Pin  string `json:"pin" binding:"required,min=6"`
}

func (a *API) register(c *gin.Context) {
	var body credentials
	if err := c.ShouldBindJSON(&body); err != nil {
		fail(c, 400, "name and a pin of six characters are required")
		return
	}
	role := "member"
	if body.Name == a.admin {
		role = "admin"
	}
	member, err := a.store.AddMember(c.Request.Context(), body.Name, hash(body.Pin), role)
	if errors.Is(err, store.ErrTaken) {
		fail(c, http.StatusConflict, "this name is taken")
		return
	}
	if err != nil {
		fail(c, 500, "could not register")
		return
	}
	c.JSON(http.StatusCreated, member)
}

func (a *API) login(c *gin.Context) {
	var body credentials
	if err := c.ShouldBindJSON(&body); err != nil {
		fail(c, 400, "name and a pin of six characters are required")
		return
	}
	member, err := a.store.MemberByPin(c.Request.Context(), body.Name, hash(body.Pin))
	if err != nil {
		fail(c, http.StatusUnauthorized, "wrong name or pin")
		return
	}
	token := make([]byte, 24)
	_, _ = rand.Read(token)
	if err := a.store.AddSession(c.Request.Context(), hash(hex.EncodeToString(token)), member.ID); err != nil {
		fail(c, 500, "could not sign in")
		return
	}
	c.JSON(200, gin.H{"token": hex.EncodeToString(token), "member": member})
}

// signedIn puts the member of the bearer token in the context.
func (a *API) signedIn(c *gin.Context) {
	token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	if !ok || token == "" {
		fail(c, http.StatusUnauthorized, "sign in first")
		return
	}
	member, err := a.store.MemberBySession(c.Request.Context(), hash(token))
	if err != nil {
		fail(c, http.StatusUnauthorized, "sign in first")
		return
	}
	c.Set("member", member)
	c.Next()
}

func requireRole(role string) gin.HandlerFunc {
	return func(c *gin.Context) {
		if current(c).Role != role {
			fail(c, http.StatusForbidden, "only for an "+role)
			return
		}
		c.Next()
	}
}

func current(c *gin.Context) store.Member { return c.MustGet("member").(store.Member) }

func hash(text string) string {
	sum := sha256.Sum256([]byte(text))
	return hex.EncodeToString(sum[:])
}
