package config

import (
	"strings"
	"time"
)

// Redis is the cache, and the broker of the job queue and the realtime rooms (redis-cache).
type Redis struct {
	URL            string
	ConnectTimeout time.Duration
}

func (r *reader) redis(production bool) Redis {
	url := r.String("REDIS_URL", "")
	switch {
	case url == "" && production:
		r.fail("REDIS_URL", "is required in production")
	case url == "":
		// Matches the Compose Redis service published on 127.0.0.1:6379.
		url = "redis://localhost:6379/0"
	case !strings.HasPrefix(url, "redis://") && !strings.HasPrefix(url, "rediss://"):
		r.fail("REDIS_URL", "must be a redis:// or rediss:// URL such as redis://localhost:6379/0")
	}
	return Redis{URL: url, ConnectTimeout: r.milliseconds("REDIS_CONNECT_TIMEOUT_MS", 5_000, 1)}
}
