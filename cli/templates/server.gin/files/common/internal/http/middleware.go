package httpx

import (
	"crypto/rand"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"regexp"
	"runtime/debug"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"example.com/{{projectName}}/internal/platform/logger"
)

// RequestIDHeader carries the request ID in both directions.
const RequestIDHeader = "X-Request-ID"

const (
	requestIDKey = "praxis.request_id"
	loggerKey    = "praxis.logger"
)

// validRequestID allows letters, digits and . _ : - only, so an incoming ID cannot forge log lines or headers.
var validRequestID = regexp.MustCompile(`^[A-Za-z0-9._:-]{1,128}$`)

// RequestID is this request's ID: echoed in X-Request-ID, every log line and every error envelope.
func RequestID(c *gin.Context) string {
	if id := c.GetString(requestIDKey); id != "" {
		return id
	}
	return "unknown"
}

// Logger is the request's logger; every line it writes carries the request ID.
func Logger(c *gin.Context) *slog.Logger {
	if log, ok := c.Get(loggerKey); ok {
		if typed, ok := log.(*slog.Logger); ok {
			return typed
		}
	}
	return slog.Default()
}

// trustedPeers reports whether the direct peer is one of the trusted proxies.
type trustedPeers []*net.IPNet

func parseTrusted(proxies []string) trustedPeers {
	var nets trustedPeers
	for _, proxy := range proxies {
		if !strings.Contains(proxy, "/") {
			if ip := net.ParseIP(proxy); ip != nil && ip.To4() != nil {
				proxy += "/32"
			} else {
				proxy += "/128"
			}
		}
		if _, network, err := net.ParseCIDR(proxy); err == nil {
			nets = append(nets, network)
		}
	}
	return nets
}

func (t trustedPeers) contains(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(strings.TrimSpace(remoteAddr))
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	for _, network := range t {
		if network.Contains(ip) {
			return true
		}
	}
	return false
}

// requestID gives every request an ID. An incoming X-Request-ID is kept only when
// the request came through a trusted proxy (TRUSTED_PROXIES); otherwise a new
// UUID is generated, so clients cannot choose the ID that appears in your logs.
func requestID(base *slog.Logger, trusted trustedPeers) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.GetHeader(RequestIDHeader)
		if !validRequestID.MatchString(id) || !trusted.contains(c.Request.RemoteAddr) {
			id = newUUID()
		}
		log := base.With("request_id", id)
		c.Set(requestIDKey, id)
		c.Set(loggerKey, log)
		c.Request = c.Request.WithContext(logger.WithContext(c.Request.Context(), log))
		c.Header(RequestIDHeader, id)
		c.Next()
	}
}

func newUUID() string {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return fmt.Sprintf("t%d", time.Now().UnixNano())
	}
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// accessLog writes one line per request when it finishes: method, path without the
// query string (queries can carry tokens), status, duration and size. 5xx log as
// errors, 4xx as warnings. A rejected sign-in is also logged as a security event.
func accessLog() gin.HandlerFunc {
	return func(c *gin.Context) {
		started := time.Now()
		path := c.Request.URL.Path
		finished := false
		defer func() {
			if finished {
				return
			}
			// A panic is on its way to the recovery middleware, which answers 500.
			Logger(c).Error("request completed", "method", c.Request.Method, "path", path, "status", http.StatusInternalServerError,
				"duration_ms", time.Since(started).Milliseconds())
		}()
		c.Next()
		finished = true
		status := c.Writer.Status()
		attrs := []any{"method", c.Request.Method, "path", path, "status", status,
			"duration_ms", time.Since(started).Milliseconds(), "bytes", c.Writer.Size()}
		log := Logger(c)
		switch {
		case status >= 500:
			log.Error("request completed", attrs...)
		case status >= 400:
			log.Warn("request completed", attrs...)
		default:
			log.Info("request completed", attrs...)
		}
		if strings.HasPrefix(path, AuthPrefix+"/") && (status == http.StatusUnauthorized || status == http.StatusForbidden) {
			log.Warn("authentication rejected", "event_type", "security.auth_failure", "method", c.Request.Method, "path", path, "status", status)
		}
	}
}

// recovery turns a panic into a 500 in the error envelope and logs it with its stack.
func recovery() gin.HandlerFunc {
	return func(c *gin.Context) {
		defer func() {
			recovered := recover()
			if recovered == nil {
				return
			}
			if err, ok := recovered.(error); ok && errors.Is(err, http.ErrAbortHandler) {
				panic(recovered)
			}
			Logger(c).Error("request failed", "panic", fmt.Sprint(recovered), "stack", string(debug.Stack()))
			if !c.Writer.Written() {
				writeError(c, Internal(fmt.Errorf("panic: %v", recovered)))
			}
			c.Abort()
		}()
		c.Next()
	}
}

// errorEnvelope writes the envelope for the last error a handler or middleware
// recorded with Fail, unless a response was already written. Server errors are
// logged with the request ID; client errors at debug level.
func errorEnvelope(exposeInternal bool) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
		last := c.Errors.Last()
		if last == nil {
			return
		}
		err := toError(last.Err, exposeInternal)
		if err.Status >= 500 {
			Logger(c).Error("request failed", "code", err.Code, "error", last.Err)
		} else {
			Logger(c).Debug(err.Message, "code", err.Code, "status", err.Status)
		}
		if c.Writer.Written() {
			return
		}
		writeError(c, err)
	}
}

// notFound answers every request no route matched: 404 route_not_found in the envelope.
func notFound(c *gin.Context) {
	writeError(c, NotFound("route_not_found", fmt.Sprintf("No route matches %s %s.", c.Request.Method, c.Request.URL.Path)))
}
