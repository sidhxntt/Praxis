package auth

import (
	"net/http"

	httpx "example.com/{{projectName}}/internal/http"
)

// The module's errors, in the shared envelope.
var (
	ErrEmailTaken         = httpx.Conflict("email_taken", "An account with this email already exists.")
	ErrInvalidCredentials = httpx.NewError(http.StatusUnauthorized, "invalid_credentials", "The email or password is wrong.")
	ErrUserNotFound       = httpx.Unauthorized("The account no longer exists.")
	ErrInvalidRefresh     = httpx.NewError(http.StatusUnauthorized, "invalid_refresh_token", "The refresh token is invalid, expired or already used.")
)
