package httpx

import (
	"fmt"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"

	"example.com/{{projectName}}/internal/config"
)

// bodyLimit refuses bodies over HTTP_BODY_LIMIT_BYTES with 413 payload_too_large: at
// once when Content-Length says so, otherwise when a handler reads past the limit.
func bodyLimit(limit int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.ContentLength > limit {
			Fail(c, &http.MaxBytesError{Limit: limit})
			return
		}
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
		}
		c.Next()
	}
}

// RateLimitStore counts requests per key in fixed windows. The default keeps the
// counters in this process's memory, which is right for one instance; with several
// instances a shared store (Redis) makes the limit global.
type RateLimitStore interface {
	// Hit counts one request for key in the window that contains now and returns the
	// count so far and when the window resets.
	Hit(key string, window time.Duration, now time.Time) (count int, reset time.Time, err error)
}

// MemoryRateLimitStore is the in-process store.
type MemoryRateLimitStore struct {
	mu        sync.Mutex
	windows   map[string]*fixedWindow
	lastSweep time.Time
}

type fixedWindow struct {
	count int
	reset time.Time
}

// NewMemoryRateLimitStore returns an empty store.
func NewMemoryRateLimitStore() *MemoryRateLimitStore {
	return &MemoryRateLimitStore{windows: map[string]*fixedWindow{}}
}

// Hit implements RateLimitStore.
func (s *MemoryRateLimitStore) Hit(key string, window time.Duration, now time.Time) (int, time.Time, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if now.Sub(s.lastSweep) > time.Minute {
		for name, existing := range s.windows {
			if !now.Before(existing.reset) {
				delete(s.windows, name)
			}
		}
		s.lastSweep = now
	}
	current, ok := s.windows[key]
	if !ok || !now.Before(current.reset) {
		current = &fixedWindow{reset: now.Add(window)}
		s.windows[key] = current
	}
	current.count++
	return current.count, current.reset, nil
}

// rateLimit limits requests per client IP (c.ClientIP, which honours
// TRUSTED_PROXIES) per window, for requests whose path starts with prefix. Responses
// carry the IETF RateLimit and RateLimit-Policy headers; over the limit the answer
// is 429 rate_limited with Retry-After.
func rateLimit(name, prefix string, limit config.Limit, store RateLimitStore) gin.HandlerFunc {
	windowSeconds := int(math.Ceil(limit.Window.Seconds()))
	policy := fmt.Sprintf("%q;q=%d;w=%d", name, limit.Max, windowSeconds)
	return func(c *gin.Context) {
		if prefix != "" && c.Request.URL.Path != prefix && !strings.HasPrefix(c.Request.URL.Path, prefix+"/") {
			c.Next()
			return
		}
		now := time.Now()
		count, reset, err := store.Hit(name+":"+c.ClientIP(), limit.Window, now)
		if err != nil {
			// A limiter that cannot count lets the request through rather than taking the API down.
			Logger(c).Warn("rate limit store failed", "limiter", name, "error", err)
			c.Next()
			return
		}
		remaining := limit.Max - count
		if remaining < 0 {
			remaining = 0
		}
		resetSeconds := int(math.Ceil(reset.Sub(now).Seconds()))
		header := c.Writer.Header()
		header.Add("RateLimit-Policy", policy)
		header.Add("RateLimit", fmt.Sprintf("%q;r=%d;t=%d", name, remaining, resetSeconds))
		if count > limit.Max {
			Fail(c, RateLimited(resetSeconds))
			return
		}
		c.Next()
	}
}
