// Package config is the only place the environment is interpreted. The composition
// root (cmd/api) calls Load once with os.Getenv; everything else receives the typed
// Config. A missing or invalid value stops the process with the variable's name,
// and production refuses unsafe settings.
package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// MinSecretLength is the shortest signing key or secret production accepts.
const MinSecretLength = 32

// DefaultPort is where the API listens when neither PORT nor HTTP_ADDRESS is set.
const DefaultPort = 8080

// developmentDatabaseURL matches the Compose PostgreSQL service published on 127.0.0.1:5432.
// It is used only when DATABASE_URL is unset outside production.
const developmentDatabaseURL = "postgres://app:app@localhost:5432/app?sslmode=disable" // #nosec G101 -- local-only fallback

// placeholderMarkers are fragments .env.example files use; a production value that
// still contains one was copied from an example and is refused.
var placeholderMarkers = []string{"change-me", "changeme", "replace-me", "placeholder", "example-secret"}

// secretName matches variables that hold secrets: never logged, 32+ characters in production.
var secretName = regexp.MustCompile(`(_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY)$`)

// Error names the environment variable at fault.
type Error struct {
	Key    string
	Detail string
}

func (e *Error) Error() string { return "invalid configuration: " + e.Key + " " + e.Detail }

// Limit is a rate limit: at most Max requests per client in each Window.
type Limit struct {
	Window time.Duration
	Max    int
}

// Config is every setting the API reads, typed and validated.
type Config struct {
	Environment  string
	IsProduction bool
	HTTP         HTTP
	CORS         CORS
	Log          Log
	Database     Database
	RateLimit    RateLimit
	Idempotency  Idempotency
	Health       Health
	Shutdown     Shutdown
	// Settings capabilities add, each under its own field.
	// @praxis:config-shape
}

// HTTP is the listener and request limits.
type HTTP struct {
	// Host is the interface to bind; empty binds every interface (what a container needs).
	Host             string
	Port             int
	BodyLimitBytes   int64
	HeadersTimeout   time.Duration
	RequestTimeout   time.Duration
	KeepAliveTimeout time.Duration
	// TrustedProxies are the proxies (IP addresses and CIDR ranges) whose
	// X-Forwarded-For and X-Request-ID headers are believed.
	TrustedProxies []string
}

// Address is the host:port the server listens on.
func (h HTTP) Address() string { return net.JoinHostPort(h.Host, strconv.Itoa(h.Port)) }

// CORS lists the browser origins allowed to call the API; empty means same-origin only.
type CORS struct {
	Origins []string
}

// Log is the structured logger's level.
type Log struct {
	Level slog.Level
}

// Database is the PostgreSQL pool.
type Database struct {
	URL              string
	PoolMax          int32
	StatementTimeout time.Duration
	ConnectTimeout   time.Duration
}

// RateLimit holds the global limit and the stricter one under /api/v1/auth.
type RateLimit struct {
	Global Limit
	Auth   Limit
}

// Idempotency is how long Idempotency-Key responses are kept, and how long an
// unfinished request holds its key.
type Idempotency struct {
	TTL  time.Duration
	Lock time.Duration
}

// Health bounds each readiness check.
type Health struct {
	CheckTimeout time.Duration
}

// Shutdown bounds the HTTP drain and each adapter's stop.
type Shutdown struct {
	DrainTimeout time.Duration
	TaskTimeout  time.Duration
}

// Getenv reads one variable; os.Getenv in production, a map in tests.
type Getenv func(string) string

// Load reads, validates and types the environment. It returns an *Error naming the
// first variable at fault.
func Load(getenv Getenv) (Config, error) {
	r := newReader(getenv)
	environment := r.oneOf("APP_ENV", "development", "development", "test", "production")
	production := environment == "production"
	host, port := r.listenAddress()
	cfg := Config{
		Environment:  environment,
		IsProduction: production,
		HTTP: HTTP{
			Host:             host,
			Port:             port,
			BodyLimitBytes:   int64(r.integer("HTTP_BODY_LIMIT_BYTES", 1_048_576, 1, 100*1024*1024)),
			HeadersTimeout:   r.milliseconds("HTTP_HEADERS_TIMEOUT_MS", 10_000, 1),
			RequestTimeout:   r.milliseconds("HTTP_REQUEST_TIMEOUT_MS", 30_000, 1),
			KeepAliveTimeout: r.milliseconds("HTTP_KEEP_ALIVE_TIMEOUT_MS", 5_000, 1),
			TrustedProxies:   r.trustedProxies("TRUSTED_PROXIES"),
		},
		CORS:     CORS{Origins: r.origins("CORS_ORIGIN")},
		Log:      Log{Level: r.logLevel("LOG_LEVEL")},
		Database: r.database(production),
		RateLimit: RateLimit{
			Global: Limit{Window: r.milliseconds("RATE_LIMIT_WINDOW_MS", 60_000, 1), Max: r.integer("RATE_LIMIT_MAX", 300, 1, 1_000_000)},
			Auth:   Limit{Window: r.milliseconds("AUTH_RATE_LIMIT_WINDOW_MS", 900_000, 1), Max: r.integer("AUTH_RATE_LIMIT_MAX", 20, 1, 1_000_000)},
		},
		Idempotency: Idempotency{TTL: time.Duration(r.integer("IDEMPOTENCY_TTL_SECONDS", 86_400, 60, 30*24*3_600)) * time.Second},
		Health:      Health{CheckTimeout: r.milliseconds("HEALTH_CHECK_TIMEOUT_MS", 2_000, 1)},
		Shutdown: Shutdown{
			DrainTimeout: r.milliseconds("SHUTDOWN_DRAIN_TIMEOUT_MS", 10_000, 1),
			TaskTimeout:  r.milliseconds("SHUTDOWN_TASK_TIMEOUT_MS", 5_000, 1),
		},
	}
	// A request that crashed mid-flight releases its key once it can no longer be running.
	cfg.Idempotency.Lock = cfg.HTTP.RequestTimeout + 5*time.Second
	// @praxis:config
	if r.err == nil && cfg.HTTP.HeadersTimeout > cfg.HTTP.RequestTimeout {
		r.fail("HTTP_HEADERS_TIMEOUT_MS", fmt.Sprintf("(%d) must not exceed HTTP_REQUEST_TIMEOUT_MS (%d)", cfg.HTTP.HeadersTimeout.Milliseconds(), cfg.HTTP.RequestTimeout.Milliseconds()))
	}
	if r.err == nil && production {
		r.productionGuards()
	}
	if r.err != nil {
		return Config{}, r.err
	}
	return cfg, nil
}

// LoadDatabase reads only what cmd/migrate needs: the environment and the database.
func LoadDatabase(getenv Getenv) (Database, slog.Level, error) {
	r := newReader(getenv)
	production := r.oneOf("APP_ENV", "development", "development", "test", "production") == "production"
	database := r.database(production)
	level := r.logLevel("LOG_LEVEL")
	if r.err == nil && production {
		r.productionGuards()
	}
	return database, level, r.err
}

// ListenAddress reads PORT and HTTP_ADDRESS only, for `api healthcheck`.
func ListenAddress(getenv Getenv) (string, int, error) {
	r := newReader(getenv)
	host, port := r.listenAddress()
	return host, port, r.err
}

// reader reads variables, records the first error and remembers every key it read,
// so the production guards check exactly the variables the API declares.
type reader struct {
	getenv Getenv
	err    error
	keys   []string
}

func newReader(getenv Getenv) *reader { return &reader{getenv: getenv} }

func (r *reader) value(key string) string {
	r.keys = append(r.keys, key)
	return strings.TrimSpace(r.getenv(key))
}

func (r *reader) fail(key, detail string) {
	if r.err == nil {
		r.err = &Error{Key: key, Detail: detail}
	}
}

// String reads an optional value; empty means fallback.
func (r *reader) String(key, fallback string) string {
	if value := r.value(key); value != "" {
		return value
	}
	return fallback
}

// Required reads a value that must be set.
func (r *reader) Required(key string) string {
	value := r.value(key)
	if value == "" {
		r.fail(key, "is required")
	}
	return value
}

func (r *reader) oneOf(key, fallback string, allowed ...string) string {
	value := r.String(key, fallback)
	for _, item := range allowed {
		if value == item {
			return value
		}
	}
	r.fail(key, fmt.Sprintf("must be one of %s (received %q)", strings.Join(allowed, ", "), value))
	return fallback
}

func (r *reader) integer(key string, fallback, minimum, maximum int) int {
	raw := r.value(key)
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	switch {
	case err != nil:
		r.fail(key, "must be a whole number")
	case value < minimum:
		r.fail(key, fmt.Sprintf("must be at least %d", minimum))
	case value > maximum:
		r.fail(key, fmt.Sprintf("must be at most %d", maximum))
	default:
		return value
	}
	return fallback
}

func (r *reader) milliseconds(key string, fallback, minimum int) time.Duration {
	return time.Duration(r.integer(key, fallback, minimum, 3_600_000)) * time.Millisecond
}

// Boolean reads true/false (also 1/0, yes/no).
func (r *reader) Boolean(key string, fallback bool) bool {
	switch strings.ToLower(r.value(key)) {
	case "":
		return fallback
	case "true", "1", "yes":
		return true
	case "false", "0", "no":
		return false
	}
	r.fail(key, "must be true or false")
	return fallback
}

// List reads a comma-separated value, ignoring blanks.
func (r *reader) List(key string) []string {
	return splitList(r.value(key))
}

func splitList(value string) []string {
	var items []string
	for _, item := range strings.Split(value, ",") {
		if item = strings.TrimSpace(item); item != "" {
			items = append(items, item)
		}
	}
	return items
}

func (r *reader) logLevel(key string) slog.Level {
	switch strings.ToLower(r.String(key, "info")) {
	case "debug", "trace":
		return slog.LevelDebug
	case "info":
		return slog.LevelInfo
	case "warn", "warning":
		return slog.LevelWarn
	case "error", "fatal":
		return slog.LevelError
	}
	r.fail(key, "must be one of debug, info, warn, error")
	return slog.LevelInfo
}

// listenAddress: PORT wins; HTTP_ADDRESS (":8080", "0.0.0.0:8080" or "8080") is
// accepted as an alias and may also name the interface. Both set with different
// ports is an error naming HTTP_ADDRESS.
func (r *reader) listenAddress() (string, int) {
	port := r.integer("PORT", 0, 0, 65_535)
	portSet := r.getenv("PORT") != ""
	alias := r.value("HTTP_ADDRESS")
	if alias == "" {
		if !portSet {
			return "", DefaultPort
		}
		return "", port
	}
	host, aliasPort, ok := parseHTTPAddress(alias)
	if !ok {
		r.fail("HTTP_ADDRESS", fmt.Sprintf("must look like \":8080\", \"0.0.0.0:8080\" or \"8080\" (received %q)", alias))
		return "", DefaultPort
	}
	if portSet && aliasPort != port {
		r.fail("HTTP_ADDRESS", fmt.Sprintf("names port %d but PORT is %d; set one of them", aliasPort, port))
	}
	return host, aliasPort
}

func parseHTTPAddress(value string) (string, int, bool) {
	if !strings.Contains(value, ":") {
		value = ":" + value
	}
	host, rawPort, err := net.SplitHostPort(value)
	if err != nil {
		return "", 0, false
	}
	port, err := strconv.Atoi(rawPort)
	if err != nil || port < 0 || port > 65_535 {
		return "", 0, false
	}
	return host, port, true
}

// trustedProxies accepts IP addresses, CIDR ranges and the names loopback,
// linklocal and uniquelocal (the private ranges a Docker or Kubernetes network uses).
func (r *reader) trustedProxies(key string) []string {
	var proxies []string
	for _, item := range r.List(key) {
		switch item {
		case "loopback":
			proxies = append(proxies, "127.0.0.0/8", "::1/128")
		case "linklocal":
			proxies = append(proxies, "169.254.0.0/16", "fe80::/10")
		case "uniquelocal":
			proxies = append(proxies, "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7")
		default:
			if _, _, err := net.ParseCIDR(item); err == nil {
				proxies = append(proxies, item)
				continue
			}
			if net.ParseIP(item) != nil {
				proxies = append(proxies, item)
				continue
			}
			r.fail(key, fmt.Sprintf("has %q, which is not an IP address, a CIDR range, loopback, linklocal or uniquelocal", item))
		}
	}
	return proxies
}

func (r *reader) origins(key string) []string {
	var origins []string
	for _, item := range r.List(key) {
		if item == "*" {
			origins = append(origins, item)
			continue
		}
		parsed, err := url.Parse(strings.TrimSuffix(item, "/"))
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" ||
			parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || parsed.User != nil {
			r.fail(key, fmt.Sprintf("has %q, which is not an origin such as https://app.example.com (scheme, host and optional port, no path)", item))
			continue
		}
		origins = append(origins, parsed.Scheme+"://"+strings.ToLower(parsed.Host))
	}
	return origins
}

var postgresURL = regexp.MustCompile(`^postgres(ql)?://\S+$`)

func (r *reader) database(production bool) Database {
	raw := r.value("DATABASE_URL")
	switch {
	case raw == "" && production:
		r.fail("DATABASE_URL", "is required in production")
	case raw == "":
		raw = developmentDatabaseURL
	case !postgresURL.MatchString(raw):
		r.fail("DATABASE_URL", "must be a PostgreSQL connection string such as postgres://user:password@localhost:5432/app")
	}
	return Database{
		URL:              raw,
		PoolMax:          int32(r.integer("DATABASE_POOL_MAX", 10, 1, 1_000)), // #nosec G115 -- bounded to 1..1000
		StatementTimeout: r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 5_000, 0),
		ConnectTimeout:   r.milliseconds("DATABASE_CONNECT_TIMEOUT_MS", 5_000, 1),
	}
}

// productionGuards refuses "*" CORS, debug logging, secrets under 32 characters and
// any declared value still carrying an example placeholder.
func (r *reader) productionGuards() {
	if r.err != nil {
		return
	}
	for _, origin := range splitList(r.getenv("CORS_ORIGIN")) {
		if origin == "*" {
			r.fail("CORS_ORIGIN", "must list explicit origins in production; \"*\" is refused")
			return
		}
	}
	if level := strings.ToLower(strings.TrimSpace(r.getenv("LOG_LEVEL"))); level == "debug" || level == "trace" {
		r.fail("LOG_LEVEL", fmt.Sprintf("%q is refused in production because debug logs can carry request data; use info or warn", level))
		return
	}
	seen := map[string]bool{}
	for _, key := range r.keys {
		if seen[key] {
			continue
		}
		seen[key] = true
		value := strings.TrimSpace(r.getenv(key))
		if value == "" {
			continue
		}
		lower := strings.ToLower(value)
		for _, marker := range placeholderMarkers {
			if strings.Contains(lower, marker) {
				r.fail(key, fmt.Sprintf("still contains the example placeholder %q; set a real value before running in production", marker))
				return
			}
		}
		if secretName.MatchString(key) && len(value) < MinSecretLength {
			r.fail(key, fmt.Sprintf("must be at least %d characters in production (it has %d)", MinSecretLength, len(value)))
			return
		}
	}
}

// IsConfigError reports whether err names a variable (an *Error).
func IsConfigError(err error) bool {
	var target *Error
	return errors.As(err, &target)
}
