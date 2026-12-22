package social

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"example.com/{{projectName}}/internal/config"
)

func newService() *Service {
	return NewService(config.Social{
		SessionSecret: []byte("test-only-session-secret-0123456789abcdef"),
		Providers:     map[string]config.SocialProvider{"github": {ClientID: "client", ClientSecret: "secret", CallbackURL: "http://localhost:8080/api/v1/auth/social/github/callback"}},
	})
}

func TestStartRedirectsWithAServerGeneratedStateAndPKCE(t *testing.T) {
	location, cookie, err := newService().Start("github")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := url.Parse(location)
	if err != nil {
		t.Fatal(err)
	}
	query := parsed.Query()
	if !strings.HasPrefix(location, "https://github.com/login/oauth/authorize?") || query.Get("client_id") != "client" ||
		query.Get("state") == "" || query.Get("code_challenge_method") != "S256" {
		t.Errorf("location = %s", location)
	}
	stored, err := unseal(newService().cfg.SessionSecret, cookie, time.Now())
	if err != nil || stored.State != query.Get("state") || stored.Provider != "github" {
		t.Errorf("cookie = %+v (%v)", stored, err)
	}
}

func TestUnknownAndUnconfiguredProvidersAreNotFound(t *testing.T) {
	for _, name := range []string{"facebook", "google"} {
		if _, _, err := newService().Start(name); !errors.Is(err, ErrUnknownProvider) {
			t.Errorf("%s gave %v", name, err)
		}
	}
}

func TestACallbackWithoutTheStateIsRefused(t *testing.T) {
	service := newService()
	_, cookie, err := service.Start("github")
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	cases := map[string][2]string{
		"no cookie":       {"", "state"},
		"forged cookie":   {cookie + "x", "state"},
		"different state": {cookie, "another-state"},
	}
	for name, input := range cases {
		if _, err := service.Callback(ctx, "github", "code", input[1], input[0]); !errors.Is(err, ErrSignInFailed) {
			t.Errorf("%s gave %v", name, err)
		}
	}
	service.now = func() time.Time { return time.Now().Add(time.Hour) }
	stored, _ := unseal(service.cfg.SessionSecret, cookie, time.Now())
	if _, err := service.Callback(ctx, "github", "code", stored.State, cookie); !errors.Is(err, ErrSignInFailed) {
		t.Errorf("an expired state gave %v", err)
	}
}
