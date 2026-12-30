package tools

import (
	"net/http"

	httpx "github.com/acme/toolshed/internal/http"
)

var (
	errLimit      = &httpx.Refusal{Status: http.StatusBadRequest, Message: "limit must be between 1 and 100"}
	errNewTool    = &httpx.Refusal{Status: http.StatusBadRequest, Message: "title is required, and dailyFee must be between 0 and 5000"}
	errNoSuchTool = &httpx.Refusal{Status: http.StatusNotFound, Message: "no such tool"}
	errReadTools  = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not read the tools"}
	errReadTool   = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not read the tool"}
	errAddTool    = &httpx.Refusal{Status: http.StatusInternalServerError, Message: "could not add the tool"}
)
