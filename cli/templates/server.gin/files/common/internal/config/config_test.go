package config

import (
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"
)

func load(t *testing.T, env map[string]string) (Config, error) {
	t.Helper()
	return Load(func(key string) string { return env[key] })
}

func keyOf(t *testing.T, err error) string {
	t.Helper()
	var configErr *Error
	if !errors.As(err, &configErr) {
		t.Fatalf("expected a configuration error, got %v", err)
	}
	return configErr.Key
}

// production is a valid production environment; tests change one value at a time.
func production() map[string]string {
	return map[string]string{
		"APP_ENV":      "production",
		"DATABASE_URL": "postgres://app:a-real-password@db.internal:5432/app",
		"CORS_ORIGIN":  "https://app.example.com",
		// @praxis:config
	}
}

func TestDefaults(t *testing.T) {
	cfg, err := load(t, map[string]string{})
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Environment != "development" || cfg.IsProduction {
		t.Errorf("environment = %q", cfg.Environment)
	}
	if cfg.HTTP.Port != DefaultPort || cfg.HTTP.Address() != ":8080" {
		t.Errorf("address = %q", cfg.HTTP.Address())
	}
	if cfg.Log.Level != slog.LevelInfo {
		t.Errorf("log level = %v", cfg.Log.Level)
	}
	if cfg.RateLimit.Global.Max != 300 || cfg.RateLimit.Auth.Max != 20 || cfg.RateLimit.Auth.Window != 15*time.Minute {
		t.Errorf("rate limits = %+v", cfg.RateLimit)
	}
	if cfg.Idempotency.TTL != 24*time.Hour || cfg.Idempotency.Lock != 35*time.Second {
		t.Errorf("idempotency = %+v", cfg.Idempotency)
	}
	if cfg.HTTP.BodyLimitBytes != 1_048_576 || len(cfg.CORS.Origins) != 0 {
		t.Errorf("http = %+v, cors = %+v", cfg.HTTP, cfg.CORS)
	}
}

func TestInvalidValuesNameTheVariable(t *testing.T) {
	cases := map[string]map[string]string{
		"APP_ENV":                 {"APP_ENV": "staging"},
		"PORT":                    {"PORT": "eighty"},
		"HTTP_ADDRESS":            {"PORT": "8080", "HTTP_ADDRESS": ":9090"},
		"DATABASE_URL":            {"DATABASE_URL": "mysql://nope"},
		"DATABASE_POOL_MAX":       {"DATABASE_POOL_MAX": "0"},
		"RATE_LIMIT_MAX":          {"RATE_LIMIT_MAX": "-1"},
		"CORS_ORIGIN":             {"CORS_ORIGIN": "https://app.example.com/path"},
		"TRUSTED_PROXIES":         {"TRUSTED_PROXIES": "proxy.example.com"},
		"LOG_LEVEL":               {"LOG_LEVEL": "loud"},
		"HTTP_HEADERS_TIMEOUT_MS": {"HTTP_HEADERS_TIMEOUT_MS": "40000", "HTTP_REQUEST_TIMEOUT_MS": "30000"},
	}
	for want, env := range cases {
		_, err := load(t, env)
		if got := keyOf(t, err); got != want {
			t.Errorf("%v: error names %s, want %s", env, got, want)
		}
	}
}

func TestListenAddressAcceptsTheAlias(t *testing.T) {
	cfg, err := load(t, map[string]string{"HTTP_ADDRESS": "0.0.0.0:7000"})
	if err != nil || cfg.HTTP.Address() != "0.0.0.0:7000" {
		t.Fatalf("address = %q (%v)", cfg.HTTP.Address(), err)
	}
	cfg, err = load(t, map[string]string{"PORT": "7001", "HTTP_ADDRESS": ":7001"})
	if err != nil || cfg.HTTP.Port != 7001 {
		t.Fatalf("port = %d (%v)", cfg.HTTP.Port, err)
	}
}

func TestTrustedProxyNames(t *testing.T) {
	cfg, err := load(t, map[string]string{"TRUSTED_PROXIES": "uniquelocal, 203.0.113.7"})
	if err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(cfg.HTTP.TrustedProxies, ","); got != "10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7,203.0.113.7" {
		t.Errorf("trusted proxies = %s", got)
	}
}

func TestProductionAcceptsAValidEnvironment(t *testing.T) {
	cfg, err := load(t, production())
	if err != nil {
		t.Fatal(err)
	}
	if !cfg.IsProduction || cfg.CORS.Origins[0] != "https://app.example.com" {
		t.Errorf("config = %+v", cfg)
	}
}

func TestProductionGuards(t *testing.T) {
	cases := map[string]map[string]string{
		"DATABASE_URL": {"DATABASE_URL": ""},
		"CORS_ORIGIN":  {"CORS_ORIGIN": "*"},
		"LOG_LEVEL":    {"LOG_LEVEL": "debug"},
	}
	for want, change := range cases {
		env := production()
		for key, value := range change {
			env[key] = value
		}
		_, err := load(t, env)
		if got := keyOf(t, err); got != want {
			t.Errorf("%v: error names %s, want %s", change, got, want)
		}
	}
	env := production()
	env["DATABASE_URL"] = "postgres://app:change-me@db.internal:5432/app"
	if _, err := load(t, env); keyOf(t, err) != "DATABASE_URL" || !strings.Contains(err.Error(), "placeholder") {
		t.Errorf("a placeholder was accepted in production: %v", err)
	}
}

func TestDevelopmentAllowsTheLocalDatabaseAndAnyOrigin(t *testing.T) {
	cfg, err := load(t, map[string]string{"CORS_ORIGIN": "*", "LOG_LEVEL": "debug"})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(cfg.Database.URL, "localhost:5432") || cfg.CORS.Origins[0] != "*" {
		t.Errorf("config = %+v", cfg)
	}
}

func TestSecretLengthInProduction(t *testing.T) {
	r := newReader(func(key string) string {
		return map[string]string{"APP_ENV": "production", "EXAMPLE_SIGNING_KEY": "short"}[key]
	})
	_ = r.String("EXAMPLE_SIGNING_KEY", "")
	r.productionGuards()
	if r.err == nil || keyOf(t, r.err) != "EXAMPLE_SIGNING_KEY" {
		t.Errorf("a short signing key was accepted: %v", r.err)
	}
}
