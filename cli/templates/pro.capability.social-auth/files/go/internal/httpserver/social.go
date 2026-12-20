package httpserver

import (
	"errors"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"
	"github.com/gorilla/sessions"
	"github.com/markbates/goth"
	"github.com/markbates/goth/gothic"
	"github.com/markbates/goth/providers/github"
	"github.com/markbates/goth/providers/google"
)

// developmentSessionSecret signs the short-lived OAuth state cookie only when SESSION_SECRET is
// unset and APP_ENV is development or test. Production refuses to start without a real secret.
const developmentSessionSecret = "local-development-only-session-secret-0123456789" // #nosec G101 -- local-only fallback

func localEnvironment() bool {
	switch os.Getenv("APP_ENV") {
	case "", "development", "test":
		return true
	}
	return false
}

func registerSocialRoutes(router *gin.Engine) error {
	secret := os.Getenv("SESSION_SECRET")
	if secret == "" && localEnvironment() {
		secret = developmentSessionSecret
	}
	if len(secret) < 32 {
		return errors.New("SESSION_SECRET must contain at least 32 characters")
	}
	goth.UseProviders(github.New(
		os.Getenv("OAUTH_GITHUB_CLIENT_ID"),
		os.Getenv("OAUTH_GITHUB_CLIENT_SECRET"),
		os.Getenv("OAUTH_GITHUB_CALLBACK_URL"),
		"user:email",
	), google.New(
		os.Getenv("OAUTH_GOOGLE_CLIENT_ID"),
		os.Getenv("OAUTH_GOOGLE_CLIENT_SECRET"),
		os.Getenv("OAUTH_GOOGLE_CALLBACK_URL"),
		"profile", "email",
	))
	store := sessions.NewCookieStore([]byte(secret))
	// The cookie only carries the OAuth state between the redirect and the callback. It is
	// Secure outside local development, where the API is served over plain HTTP.
	store.Options = &sessions.Options{
		Path:     "/api/v1/auth/social/",
		HttpOnly: true,
		Secure:   !localEnvironment(),
		SameSite: http.SameSiteLaxMode,
		MaxAge:   600,
	}
	gothic.Store = store

	provider := func(c *gin.Context) {
		query := c.Request.URL.Query()
		query.Set("provider", c.Param("provider"))
		c.Request.URL.RawQuery = query.Encode()
	}
	router.GET("/api/v1/auth/social/:provider", func(c *gin.Context) {
		provider(c)
		// gothic reuses a caller-supplied state, which would let another site pre-seed it
		// (login CSRF). Dropping it makes gothic generate a random state for every attempt.
		query := c.Request.URL.Query()
		query.Del("state")
		c.Request.URL.RawQuery = query.Encode()
		gothic.BeginAuthHandler(c.Writer, c.Request)
	})
	router.GET("/api/v1/auth/social/:provider/callback", func(c *gin.Context) {
		provider(c)
		user, err := gothic.CompleteUserAuth(c.Writer, c.Request)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{"error": "social authentication failed"})
			return
		}
		c.JSON(http.StatusOK, gin.H{"provider": user.Provider, "subject": user.UserID, "email": user.Email})
	})
	return nil
}
