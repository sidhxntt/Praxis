package roles

import httpx "example.com/{{projectName}}/internal/http"

// The module's errors, in the shared envelope.
var (
	ErrUnknownRole  = httpx.NotFound("unknown_role", "The policy names no such role.")
	ErrUserNotFound = httpx.NotFound("user_not_found", "There is no user with this ID.")
)
