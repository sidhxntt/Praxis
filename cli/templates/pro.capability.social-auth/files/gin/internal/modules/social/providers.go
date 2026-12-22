package social

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"time"

	"golang.org/x/oauth2"
)

// Profile is who the provider says signed in.
type Profile struct {
	Provider string  `json:"provider"`
	Subject  string  `json:"subject"`
	Email    *string `json:"email"`
}

// provider is one OAuth 2 provider: its endpoints and how to read the user's profile.
type provider struct {
	name     string
	scopes   []string
	endpoint oauth2.Endpoint
	profile  func(ctx context.Context, client *http.Client) (Profile, error)
}

var errProvider = errors.New("the provider refused or did not answer")

// providers are GitHub and Google, as data.
var providers = map[string]provider{
	"github": {
		name:   "github",
		scopes: []string{"read:user", "user:email"},
		// #nosec G101 -- the provider's public endpoint URLs, not credentials
		endpoint: oauth2.Endpoint{AuthURL: "https://github.com/login/oauth/authorize", TokenURL: "https://github.com/login/oauth/access_token", AuthStyle: oauth2.AuthStyleInParams},
		profile: func(ctx context.Context, client *http.Client) (Profile, error) {
			var account struct {
				ID int64 `json:"id"`
			}
			if err := getJSON(ctx, client, "https://api.github.com/user", &account); err != nil || account.ID == 0 {
				return Profile{}, fmt.Errorf("%w: read the GitHub user: %w", errProvider, err)
			}
			var emails []struct {
				Email    string `json:"email"`
				Primary  bool   `json:"primary"`
				Verified bool   `json:"verified"`
			}
			profile := Profile{Provider: "github", Subject: strconv.FormatInt(account.ID, 10)}
			if getJSON(ctx, client, "https://api.github.com/user/emails", &emails) == nil {
				for _, email := range emails {
					if email.Primary && email.Verified {
						profile.Email = &email.Email
					}
				}
			}
			return profile, nil
		},
	},
	"google": {
		name:   "google",
		scopes: []string{"openid", "email", "profile"},
		// #nosec G101 -- the provider's public endpoint URLs, not credentials
		endpoint: oauth2.Endpoint{AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token", AuthStyle: oauth2.AuthStyleInHeader},
		profile: func(ctx context.Context, client *http.Client) (Profile, error) {
			var account struct {
				Subject       string `json:"sub"`
				Email         string `json:"email"`
				EmailVerified bool   `json:"email_verified"`
			}
			if err := getJSON(ctx, client, "https://openidconnect.googleapis.com/v1/userinfo", &account); err != nil || account.Subject == "" {
				return Profile{}, fmt.Errorf("%w: read the Google user: %w", errProvider, err)
			}
			profile := Profile{Provider: "google", Subject: account.Subject}
			if account.EmailVerified && account.Email != "" {
				profile.Email = &account.Email
			}
			return profile, nil
		},
	},
}

func getJSON(ctx context.Context, client *http.Client, url string, into any) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	request.Header.Set("Accept", "application/json")
	response, err := client.Do(request)
	if err != nil {
		return err
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("%s answered %d", url, response.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(into)
}
