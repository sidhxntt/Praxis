// Package httpx (internal/http) is the HTTP layer: the Gin engine, its middleware,
// the error envelope and the health probes. It holds no business logic and never
// imports a feature module; cmd/api mounts the modules' routes. Import it as
//
//	httpx "example.com/{{projectName}}/internal/http"
package httpx

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/go-playground/validator/v10"
)

// Details maps a field to its problems ({"email": ["Enter a valid email."]}).
type Details map[string][]string

// Error is the error contract. Every error response, on every Praxis server stack, is
//
//	{"error": {"status": 422, "code": "validation_failed", "message": "...",
//	           "details": {"email": ["..."]}, "requestId": "..."}}
//
// details appears only when there are details. Return an *Error from a handler
// with Fail (modules add their own in internal/modules/<feature>/errors.go) and
// the error middleware writes the envelope. Anything else becomes a 500 whose
// message is generic in production; stack traces never reach a response.
type Error struct {
	Status  int
	Code    string
	Message string
	Details Details
	// Headers belong with the error (Retry-After, WWW-Authenticate).
	Headers map[string]string
	// Err is the cause, logged but never sent.
	Err error
}

func (e *Error) Error() string {
	if e.Err != nil {
		return e.Code + ": " + e.Message + ": " + e.Err.Error()
	}
	return e.Code + ": " + e.Message
}

func (e *Error) Unwrap() error { return e.Err }

// WithHeader returns a copy of e with a response header.
func (e *Error) WithHeader(name, value string) *Error {
	copied := *e
	copied.Headers = map[string]string{name: value}
	for key, existing := range e.Headers {
		if key != name {
			copied.Headers[key] = existing
		}
	}
	return &copied
}

// NewError builds an error with a stable, machine-readable snake_case code.
func NewError(status int, code, message string) *Error {
	return &Error{Status: status, Code: code, Message: message}
}

// BadRequest is 400.
func BadRequest(code, message string) *Error { return NewError(http.StatusBadRequest, code, message) }

// Unauthorized is 401 with WWW-Authenticate: Bearer.
func Unauthorized(message string) *Error {
	return NewError(http.StatusUnauthorized, "unauthorized", message).WithHeader("WWW-Authenticate", "Bearer")
}

// Forbidden is 403.
func Forbidden(message string) *Error { return NewError(http.StatusForbidden, "forbidden", message) }

// NotFound is 404.
func NotFound(code, message string) *Error { return NewError(http.StatusNotFound, code, message) }

// Conflict is 409.
func Conflict(code, message string) *Error { return NewError(http.StatusConflict, code, message) }

// Validation is 422 validation_failed with per-field details.
func Validation(details Details) *Error {
	err := NewError(http.StatusUnprocessableEntity, "validation_failed", "The request is invalid.")
	err.Details = details
	return err
}

// RateLimited is 429 with Retry-After.
func RateLimited(retryAfterSeconds int) *Error {
	if retryAfterSeconds < 1 {
		retryAfterSeconds = 1
	}
	return NewError(http.StatusTooManyRequests, "rate_limited", "Too many requests. Try again later.").
		WithHeader("Retry-After", strconv.Itoa(retryAfterSeconds))
}

// Unavailable is 503.
func Unavailable(code, message string) *Error {
	return NewError(http.StatusServiceUnavailable, code, message)
}

// Internal wraps an unexpected error as a 500.
func Internal(err error) *Error {
	return &Error{Status: http.StatusInternalServerError, Code: "internal_error", Message: internalMessage, Err: err}
}

const internalMessage = "An unexpected error occurred."

// Fail records err for the error middleware and stops the handler chain.
// Handlers return right after calling it.
func Fail(c *gin.Context, err error) {
	_ = c.Error(err)
	c.Abort()
}

// Envelope is the response body of every error.
type Envelope struct {
	Error EnvelopeBody `json:"error"`
}

// EnvelopeBody is the inside of the envelope.
type EnvelopeBody struct {
	Status    int     `json:"status"`
	Code      string  `json:"code"`
	Message   string  `json:"message"`
	Details   Details `json:"details,omitempty"`
	RequestID string  `json:"requestId"`
}

// toError maps anything a handler or middleware failed with to an *Error: *Error
// passes through, request-body problems get their own codes, and everything else
// is an internal error whose message shows only outside production.
func toError(err error, exposeInternal bool) *Error {
	var appErr *Error
	if errors.As(err, &appErr) {
		return appErr
	}
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return NewError(http.StatusRequestEntityTooLarge, "payload_too_large",
			"The request body is larger than "+strconv.FormatInt(tooLarge.Limit, 10)+" bytes.")
	}
	var syntax *json.SyntaxError
	var unmarshal *json.UnmarshalTypeError
	if errors.As(err, &syntax) || errors.As(err, &unmarshal) {
		return BadRequest("invalid_json", "The request body is not valid JSON.")
	}
	var invalid validator.ValidationErrors
	if errors.As(err, &invalid) {
		return Validation(validationDetails(invalid))
	}
	internal := Internal(err)
	if exposeInternal && err != nil && err.Error() != "" {
		internal.Message = err.Error()
	}
	return internal
}

// writeError sends the envelope for err.
func writeError(c *gin.Context, err *Error) {
	for name, value := range err.Headers {
		c.Header(name, value)
	}
	body := EnvelopeBody{Status: err.Status, Code: err.Code, Message: err.Message, RequestID: RequestID(c)}
	if len(err.Details) > 0 {
		body.Details = err.Details
	}
	c.AbortWithStatusJSON(err.Status, Envelope{Error: body})
}
