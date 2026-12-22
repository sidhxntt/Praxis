package config

import (
	"crypto/rand"
	"net/url"
	"strings"
)

// SocialProvider is one OAuth provider's client.
type SocialProvider struct {
	ClientID     string
	ClientSecret string
	CallbackURL  string
}

// Social is social sign-in (social-auth): the providers with a client ID and secret,
// and the key that seals the OAuth state cookie.
type Social struct {
	SessionSecret []byte
	SecureCookie  bool
	Providers     map[string]SocialProvider
}

func (r *reader) social(environment string) Social {
	production := environment == "production"
	social := Social{SecureCookie: production, Providers: map[string]SocialProvider{}}
	for _, name := range []string{"github", "google"} {
		prefix := "OAUTH_" + strings.ToUpper(name) + "_"
		id, secret := r.String(prefix+"CLIENT_ID", ""), r.String(prefix+"CLIENT_SECRET", "")
		callback := r.String(prefix+"CALLBACK_URL", "http://localhost:8080/api/v1/auth/social/"+name+"/callback")
		switch {
		case id == "" && secret == "":
			continue
		case id == "":
			r.fail(prefix+"CLIENT_ID", "is required when "+prefix+"CLIENT_SECRET is set")
		case secret == "":
			r.fail(prefix+"CLIENT_SECRET", "is required when "+prefix+"CLIENT_ID is set")
		}
		parsed, err := url.Parse(callback)
		local := err == nil && (parsed.Hostname() == "localhost" || parsed.Hostname() == "127.0.0.1")
		secure := err == nil && (parsed.Scheme == "https" || (parsed.Scheme == "http" && local))
		if !secure || parsed.Host == "" {
			r.fail(prefix+"CALLBACK_URL", "must be an https URL (or http on localhost)")
		}
		social.Providers[name] = SocialProvider{ClientID: id, ClientSecret: secret, CallbackURL: callback}
	}
	if production && len(social.Providers) == 0 {
		r.fail("OAUTH_GITHUB_CLIENT_ID", "or another provider's client ID and secret is required in production")
	}
	secret := r.String("SESSION_SECRET", "")
	switch {
	case secret == "" && environment != "development":
		r.fail("SESSION_SECRET", "is required outside development")
	case secret == "":
		// Development makes up a key per process: a state cookie survives only until a restart.
		random := make([]byte, 32)
		_, _ = rand.Read(random)
		social.SessionSecret = random
	case len(secret) < MinSecretLength:
		r.fail("SESSION_SECRET", "must be at least 32 characters")
	default:
		social.SessionSecret = []byte(secret)
	}
	return social
}
