package social

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	httpx "example.com/{{projectName}}/internal/http"
)

// cookiePath scopes the state cookie to the social routes.
const cookiePath = "/api/v1/auth/social/"

type handler struct {
	service *Service
	secure  bool
}

func (h handler) start(c *gin.Context) {
	location, cookie, err := h.service.Start(c.Param("provider"))
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	// #nosec G124 -- Secure is h.secure: on outside development, which serves plain http on localhost
	http.SetCookie(c.Writer, &http.Cookie{
		Name: StateCookie, Value: cookie, Path: cookiePath, MaxAge: int(stateLifetime / time.Second),
		HttpOnly: true, Secure: h.secure, SameSite: http.SameSiteLaxMode,
	})
	c.Header("Cache-Control", "no-store")
	c.Redirect(http.StatusFound, location)
}

func (h handler) callback(c *gin.Context) {
	cookie, _ := c.Cookie(StateCookie)
	// The cookie is cleared on every callback: a state is good for one attempt.
	// #nosec G124 -- Secure is h.secure, as above
	http.SetCookie(c.Writer, &http.Cookie{Name: StateCookie, Value: "", Path: cookiePath, MaxAge: -1, HttpOnly: true, Secure: h.secure, SameSite: http.SameSiteLaxMode})
	c.Header("Cache-Control", "no-store")
	profile, err := h.service.Callback(c.Request.Context(), c.Param("provider"), c.Query("code"), c.Query("state"), cookie)
	if err != nil {
		httpx.Fail(c, err)
		return
	}
	c.JSON(http.StatusOK, profile)
}
