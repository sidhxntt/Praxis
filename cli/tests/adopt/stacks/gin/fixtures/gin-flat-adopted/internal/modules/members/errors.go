package members

import (
	"net/http"

	httpx "github.com/acme/toolshed/internal/http"
)

var (
	errCredentials = &httpx.Refusal{Status: http.StatusBadRequest, Message: "name and a pin of six characters are required"}
	errNameTaken   = &httpx.Refusal{Status: http.StatusConflict, Message: "this name is taken"}
	errRegister    = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not register"}
	errWrongPin    = &httpx.Refusal{Status: http.StatusUnauthorized, Message: "wrong name or pin"}
	errSession     = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not sign in"}
	errSignIn      = &httpx.Refusal{Status: http.StatusUnauthorized, Message: "sign in first"}
)
