package social

import (
	"errors"
	"net/http"

	"golang.org/x/oauth2"

	httpx "example.com/{{projectName}}/internal/http"
)

// The module's errors, in the shared envelope.
var (
	ErrUnknownProvider     = httpx.NotFound("unknown_provider", "This sign-in provider is unknown or not configured.")
	ErrSignInFailed        = httpx.NewError(http.StatusUnauthorized, "social_sign_in_failed", "The sign-in could not be completed. Start it again.")
	ErrProviderUnavailable = httpx.NewError(http.StatusBadGateway, "provider_unavailable", "The sign-in provider did not answer. Try again later.")
)

func asRetrieve(err error, target **oauth2.RetrieveError) bool { return errors.As(err, target) }
