package main

import "testing"

func TestHealthcheckURLFollowsHTTPAddress(t *testing.T) {
	cases := map[string]string{
		"":               "http://127.0.0.1:8080/api/v1/health/live",
		":8080":          "http://127.0.0.1:8080/api/v1/health/live",
		":9090":          "http://127.0.0.1:9090/api/v1/health/live",
		"0.0.0.0:7000":   "http://127.0.0.1:7000/api/v1/health/live",
		"127.0.0.1:7001": "http://127.0.0.1:7001/api/v1/health/live",
		"[::]:7002":      "http://127.0.0.1:7002/api/v1/health/live",
	}
	for address, want := range cases {
		if got := healthcheckURL(address); got != want {
			t.Errorf("healthcheckURL(%q) = %q, want %q", address, got, want)
		}
	}
}
