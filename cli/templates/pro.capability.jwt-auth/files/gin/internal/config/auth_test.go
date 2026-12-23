package config

import (
	"strconv"
	"testing"
	"time"
)

func TestAuthLifetimeDefaults(t *testing.T) {
	cfg, err := load(t, map[string]string{})
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Auth.AccessTTL != 15*time.Minute || cfg.Auth.RefreshTTL != 7*24*time.Hour {
		t.Errorf("lifetimes = %v, %v", cfg.Auth.AccessTTL, cfg.Auth.RefreshTTL)
	}
}

// The ranges are Express's and Django's: an access token 1 minute to 1 day, a refresh
// token 5 minutes to 90 days. A value outside names the variable.
func TestAuthLifetimeRanges(t *testing.T) {
	if MinAccessTTLSeconds != 60 || MaxAccessTTLSeconds != 86_400 || MinRefreshTTLSeconds != 300 || MaxRefreshTTLSeconds != 7_776_000 {
		t.Fatal("the JWT lifetime ranges must stay those of Express and Django")
	}
	for key, value := range map[string]int{
		"JWT_TTL_SECONDS":         MaxAccessTTLSeconds,
		"JWT_REFRESH_TTL_SECONDS": MaxRefreshTTLSeconds,
	} {
		if _, err := load(t, map[string]string{key: strconv.Itoa(value)}); err != nil {
			t.Errorf("%s=%d: %v", key, value, err)
		}
	}
	refused := []struct{ key, value string }{
		{"JWT_TTL_SECONDS", "59"},
		{"JWT_TTL_SECONDS", strconv.Itoa(MaxAccessTTLSeconds + 1)},
		{"JWT_TTL_SECONDS", strconv.Itoa(30 * 24 * 3_600)},
		{"JWT_REFRESH_TTL_SECONDS", "299"},
		{"JWT_REFRESH_TTL_SECONDS", strconv.Itoa(MaxRefreshTTLSeconds + 1)},
	}
	for _, item := range refused {
		_, err := load(t, map[string]string{item.key: item.value})
		if got := keyOf(t, err); got != item.key {
			t.Errorf("%s=%s: error names %s", item.key, item.value, got)
		}
	}
}
