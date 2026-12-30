package httpx

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"time"

	"github.com/gin-gonic/gin"

	"example.com/{{projectName}}/internal/platform/idempotency"
)

const (
	// IdempotencyKeyHeader is the request header that makes a POST or PATCH safe to retry.
	IdempotencyKeyHeader = "Idempotency-Key"
	// ReplayedHeader marks a replayed response.
	ReplayedHeader = "Idempotent-Replayed"
	// PrincipalKey is where an auth middleware stores the signed-in principal; keys are scoped to it.
	PrincipalKey = "praxis.principal"
)

// validIdempotencyKey is visible ASCII, 1 to 255 characters (a UUID is the usual choice).
var validIdempotencyKey = regexp.MustCompile(`^[\x21-\x7e]{1,255}$`)

// idempotencyMiddleware makes POST and PATCH safe to retry. A request with an
// Idempotency-Key header runs once; its response (status, content type, body) is
// stored in PostgreSQL and replayed, with Idempotent-Replayed: true, for every retry
// with the same key and the same request for IDEMPOTENCY_TTL_SECONDS.
//
//   - The same key with a different method, path or body: 409 idempotency_key_reused.
//   - The same key while the first request still runs: 409 idempotency_request_in_progress.
//   - A 5xx response is not stored, so the retry runs again.
//   - Requests without the header are not affected.
func idempotencyMiddleware(store idempotency.Store, ttl, lock time.Duration, exposeInternal bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		method := c.Request.Method
		key, present := c.Request.Header[http.CanonicalHeaderKey(IdempotencyKeyHeader)]
		if (method != http.MethodPost && method != http.MethodPatch) || !present || store == nil {
			c.Next()
			return
		}
		if len(key) != 1 || !validIdempotencyKey.MatchString(key[0]) {
			Fail(c, BadRequest("invalid_idempotency_key", "Idempotency-Key must be 1 to 255 visible ASCII characters, such as a UUID."))
			return
		}
		body, err := readBody(c)
		if err != nil {
			Fail(c, err)
			return
		}
		claim := idempotency.Claim{Scope: idempotencyScope(c), Key: key[0], Fingerprint: Fingerprint(method, c.Request.URL.RequestURI(), body)}
		ctx := c.Request.Context()
		outcome, stored, err := store.Begin(ctx, claim, ttl, lock)
		if err != nil {
			Fail(c, err)
			return
		}
		switch outcome {
		case idempotency.Replay:
			c.Header(ReplayedHeader, "true")
			contentType := stored.ContentType
			if contentType == "" {
				contentType = "application/octet-stream"
			}
			c.Data(stored.Status, contentType, stored.Body)
			c.Abort()
			return
		case idempotency.Mismatch:
			Fail(c, Conflict("idempotency_key_reused", "This Idempotency-Key was already used for a different request."))
			return
		case idempotency.InProgress:
			Fail(c, Conflict("idempotency_request_in_progress", "A request with this Idempotency-Key is still being processed. Retry shortly.").WithHeader("Retry-After", "1"))
			return
		}

		// Started: buffer the response, store it, then send it, so a retry that arrives
		// the moment the client sees the answer is already a replay.
		recorder := &bufferedWriter{ResponseWriter: c.Writer, status: http.StatusOK}
		c.Writer = recorder
		completed := false
		defer func() {
			c.Writer = recorder.ResponseWriter
			background := context.WithoutCancel(ctx)
			if !completed {
				// A panic or an abandoned request: free the key so the retry runs again.
				if err := store.Release(background, claim); err != nil {
					Logger(c).Error("could not release the idempotency key", "error", err)
				}
			}
		}()
		c.Next()
		// The error envelope is written after the handlers return, so record it too;
		// the outer error middleware still logs the error and sees the response written.
		if last := c.Errors.Last(); last != nil && !recorder.written {
			writeError(c, toError(last.Err, exposeInternal))
		}
		completed = true
		background := context.WithoutCancel(ctx)
		if recorder.status >= 500 {
			if err := store.Release(background, claim); err != nil {
				Logger(c).Error("could not release the idempotency key", "error", err)
			}
		} else {
			response := idempotency.Response{Status: recorder.status, Body: recorder.body.Bytes(), ContentType: recorder.Header().Get("Content-Type")}
			if err := store.Complete(background, claim, response); err != nil {
				Logger(c).Error("could not store the idempotent response", "error", err)
			}
		}
		recorder.flush()
	}
}

// idempotencyScope is whose key it is: the principal an auth middleware stored. Where none
// did, such as a sign-in of your own that only the handlers check, it is the credentials
// themselves, so a request without them never gets the answer to one that had them.
func idempotencyScope(c *gin.Context) string {
	if principal := c.GetString(PrincipalKey); principal != "" {
		return principal
	}
	authorization, cookie := c.GetHeader("Authorization"), c.GetHeader("Cookie")
	if authorization == "" && cookie == "" {
		return "anonymous"
	}
	sum := sha256.Sum256([]byte(authorization + "\n" + cookie))
	return "credential:" + hex.EncodeToString(sum[:16])
}

// Fingerprint is SHA-256 over the method, the path with its query, and the body:
// JSON bodies with their keys sorted (encoding/json sorts map keys), anything else
// as sent.
func Fingerprint(method, uri string, body []byte) string {
	canonical := body
	var parsed any
	if len(bytes.TrimSpace(body)) > 0 && json.Unmarshal(body, &parsed) == nil {
		if encoded, err := json.Marshal(parsed); err == nil {
			canonical = encoded
		}
	}
	sum := sha256.New()
	sum.Write([]byte(method + "\n" + uri + "\n"))
	sum.Write(canonical)
	return hex.EncodeToString(sum.Sum(nil))
}

func readBody(c *gin.Context) ([]byte, error) {
	if c.Request.Body == nil {
		return nil, nil
	}
	body, err := io.ReadAll(c.Request.Body)
	if err != nil {
		return nil, err
	}
	c.Request.Body = io.NopCloser(bytes.NewReader(body))
	return body, nil
}

// bufferedWriter holds the status and body until the response is stored.
type bufferedWriter struct {
	gin.ResponseWriter
	status  int
	body    bytes.Buffer
	written bool
}

func (w *bufferedWriter) WriteHeader(code int) {
	if !w.written {
		w.status = code
	}
}

func (w *bufferedWriter) WriteHeaderNow() { w.written = true }

func (w *bufferedWriter) Write(data []byte) (int, error) {
	w.written = true
	return w.body.Write(data)
}

func (w *bufferedWriter) WriteString(text string) (int, error) {
	w.written = true
	return w.body.WriteString(text)
}

func (w *bufferedWriter) Status() int { return w.status }

func (w *bufferedWriter) Size() int {
	if !w.written {
		return -1
	}
	return w.body.Len()
}

func (w *bufferedWriter) Written() bool { return w.written }

func (w *bufferedWriter) flush() {
	w.ResponseWriter.WriteHeader(w.status)
	if w.body.Len() > 0 {
		_, _ = w.ResponseWriter.Write(w.body.Bytes())
	} else {
		w.ResponseWriter.WriteHeaderNow()
	}
}
