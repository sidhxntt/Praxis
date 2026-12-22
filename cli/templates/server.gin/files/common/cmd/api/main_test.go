package main

import "testing"

func TestHealthcheckURLFollowsTheListenAddress(t *testing.T) {
	cases := []struct {
		port, address, want string
	}{
		{"", "", "http://127.0.0.1:8080/api/v1/health/live"},
		{"9090", "", "http://127.0.0.1:9090/api/v1/health/live"},
		{"", ":8080", "http://127.0.0.1:8080/api/v1/health/live"},
		{"", "0.0.0.0:7000", "http://127.0.0.1:7000/api/v1/health/live"},
		{"", "127.0.0.1:7001", "http://127.0.0.1:7001/api/v1/health/live"},
		{"", "[::]:7002", "http://127.0.0.1:7002/api/v1/health/live"},
		{"7003", ":7003", "http://127.0.0.1:7003/api/v1/health/live"},
	}
	for _, item := range cases {
		env := map[string]string{"PORT": item.port, "HTTP_ADDRESS": item.address}
		got, err := healthcheckURL(func(key string) string { return env[key] })
		if err != nil || got != item.want {
			t.Errorf("PORT=%q HTTP_ADDRESS=%q: got %q (%v), want %q", item.port, item.address, got, err, item.want)
		}
	}
	env := map[string]string{"PORT": "8080", "HTTP_ADDRESS": ":9090"}
	if _, err := healthcheckURL(func(key string) string { return env[key] }); err == nil {
		t.Error("PORT and HTTP_ADDRESS with different ports were accepted")
	}
}
