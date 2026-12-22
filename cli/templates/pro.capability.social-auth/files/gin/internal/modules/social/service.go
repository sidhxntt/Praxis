package social

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"time"

	"golang.org/x/oauth2"

	"example.com/{{projectName}}/internal/config"
)

// Service starts and finishes social sign-ins. It answers who signed in
// ({provider, subject, email}); it does not create accounts or issue tokens.
type Service struct {
	cfg config.Social
	now func() time.Time
}

// NewService returns the service for the configured providers.
func NewService(cfg config.Social) *Service { return &Service{cfg: cfg, now: time.Now} }

func (s *Service) client(name string) (*oauth2.Config, provider, error) {
	known, ok := providers[name]
	settings, configured := s.cfg.Providers[name]
	if !ok || !configured {
		return nil, provider{}, ErrUnknownProvider
	}
	return &oauth2.Config{
		ClientID:     settings.ClientID,
		ClientSecret: settings.ClientSecret,
		Endpoint:     known.endpoint,
		RedirectURL:  settings.CallbackURL,
		Scopes:       known.scopes,
	}, known, nil
}

// Start returns the provider's consent URL and the sealed state cookie. The state is
// server-generated, so a caller-supplied one is ignored (login CSRF).
func (s *Service) Start(name string) (string, string, error) {
	client, _, err := s.client(name)
	if err != nil {
		return "", "", err
	}
	state := randomToken()
	verifier := oauth2.GenerateVerifier()
	cookie := seal(s.cfg.SessionSecret, sealed{Provider: name, State: state, Verifier: verifier, Expires: s.now().Add(stateLifetime).Unix()})
	return client.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier)), cookie, nil
}

// Callback checks the state against the cookie in constant time, exchanges the code
// with the PKCE verifier, and reads the profile.
func (s *Service) Callback(ctx context.Context, name, code, state, cookie string) (Profile, error) {
	client, known, err := s.client(name)
	if err != nil {
		return Profile{}, err
	}
	stored, err := unseal(s.cfg.SessionSecret, cookie, s.now())
	if err != nil || stored.Provider != name || state == "" || code == "" ||
		subtle.ConstantTimeCompare([]byte(stored.State), []byte(state)) != 1 {
		return Profile{}, ErrSignInFailed
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	token, err := client.Exchange(ctx, code, oauth2.VerifierOption(stored.Verifier))
	if err != nil {
		var refused *oauth2.RetrieveError
		if asRetrieve(err, &refused) {
			return Profile{}, ErrSignInFailed
		}
		return Profile{}, ErrProviderUnavailable
	}
	profile, err := known.profile(ctx, client.Client(ctx, token))
	if err != nil {
		return Profile{}, ErrProviderUnavailable
	}
	return profile, nil
}

func randomToken() string {
	random := make([]byte, 32)
	_, _ = rand.Read(random)
	return base64.RawURLEncoding.EncodeToString(random)
}
