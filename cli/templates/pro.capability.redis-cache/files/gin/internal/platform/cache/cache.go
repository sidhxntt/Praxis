// Package cache is the Redis adapter (redis-cache): the client modules cache through,
// the readiness check, and a shared store for the HTTP rate limits so they hold
// across every instance.
package cache

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"

	"example.com/{{projectName}}/internal/config"
)

// Cache owns the Redis client. New does no I/O; Start verifies the connection.
type Cache struct {
	client  *redis.Client
	timeout time.Duration
}

// New builds the client from the typed config without connecting.
func New(cfg config.Redis) (*Cache, error) {
	options, err := redis.ParseURL(cfg.URL)
	if err != nil {
		return nil, fmt.Errorf("parse REDIS_URL: %w", err)
	}
	options.DialTimeout = cfg.ConnectTimeout
	return &Cache{client: redis.NewClient(options), timeout: cfg.ConnectTimeout}, nil
}

// Client is the Redis client (nil on a nil Cache, as in the contract test's router).
func (c *Cache) Client() *redis.Client {
	if c == nil {
		return nil
	}
	return c.client
}

// Name implements lifecycle.Component.
func (c *Cache) Name() string { return "cache" }

// Start verifies that Redis answers.
func (c *Cache) Start(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, c.timeout)
	defer cancel()
	if err := c.client.Ping(ctx).Err(); err != nil {
		return fmt.Errorf("connect to Redis: %w", err)
	}
	return nil
}

// Stop closes the client.
func (c *Cache) Stop(context.Context) error { return c.client.Close() }

// Check is the readiness check.
func (c *Cache) Check(ctx context.Context) error { return c.client.Ping(ctx).Err() }

// RateLimits keeps the HTTP rate-limit counters in Redis (it satisfies
// internal/http's RateLimitStore), so the limits hold across instances.
func (c *Cache) RateLimits() *RateLimits { return &RateLimits{client: c.client} }

// RateLimits is a fixed-window counter per key.
type RateLimits struct {
	client *redis.Client
}

// hit counts one request and starts the window on the first; it returns the count and the window's remaining milliseconds.
var hit = redis.NewScript(`
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[1]) end
local ttl = redis.call("PTTL", KEYS[1])
return {count, ttl}
`)

// Hit counts one request for key in its window.
func (l *RateLimits) Hit(key string, window time.Duration, now time.Time) (int, time.Time, error) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	result, err := hit.Run(ctx, l.client, []string{"rate-limit:" + key}, window.Milliseconds()).Int64Slice()
	if err != nil {
		return 0, time.Time{}, err
	}
	ttl := time.Duration(result[1]) * time.Millisecond
	if ttl < 0 {
		ttl = window
	}
	return int(result[0]), now.Add(ttl), nil
}
