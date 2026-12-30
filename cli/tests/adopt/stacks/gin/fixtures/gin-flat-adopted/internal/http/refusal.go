package httpx

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
)

// Refusal is an error of the routes this API had before it adopted Praxis:
// {"error": "a sentence"}. New modules use Error.
type Refusal struct {
	Status  int
	Message string
}

func (r *Refusal) Error() string { return r.Message }

// Refuse answers a request with an error in the old format, and stops there.
func Refuse(c *gin.Context, err error) {
	var refusal *Refusal
	if !errors.As(err, &refusal) {
		refusal = &Refusal{Status: http.StatusInternalServerError, Message: "internal error"}
	}
	c.AbortWithStatusJSON(refusal.Status, gin.H{"error": refusal.Message})
}

// RegisterPlainHealth is the probe from before the API had a prefix.
func RegisterPlainHealth(engine *gin.Engine) {
	engine.GET("/healthz", func(c *gin.Context) { c.String(http.StatusOK, "ok") })
}
