package loans

import (
	"net/http"

	httpx "github.com/acme/toolshed/internal/http"
)

var (
	errDays       = &httpx.Refusal{Status: http.StatusBadRequest, Message: "days must be between 1 and 30"}
	errLent       = &httpx.Refusal{Status: http.StatusConflict, Message: "this tool is lent"}
	errReadLoans  = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not read the loans"}
	errTooMany    = &httpx.Refusal{Status: http.StatusForbidden, Message: "give a tool back first"}
	errLend       = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not lend the tool"}
	errNoSuchLoan = &httpx.Refusal{Status: http.StatusNotFound, Message: "no such loan"}
	errEnded      = &httpx.Refusal{Status: http.StatusConflict, Message: "this loan has ended"}
	errEnd        = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not end the loan"}
)
