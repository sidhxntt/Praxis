package social

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strings"
	"time"
)

// StateCookie carries the OAuth state and the PKCE verifier between the redirect and
// the callback, sealed with SESSION_SECRET (HMAC-SHA256) with its provider and expiry,
// so there is no server-side session store.
const StateCookie = "praxis_oauth_state"

// stateLifetime is how long a sign-in may take.
const stateLifetime = 10 * time.Minute

type sealed struct {
	Provider string `json:"p"`
	State    string `json:"s"`
	Verifier string `json:"v"`
	Expires  int64  `json:"e"`
}

var errState = errors.New("the state is missing, forged or expired")

func seal(key []byte, value sealed) string {
	payload, _ := json.Marshal(value)
	body := base64.RawURLEncoding.EncodeToString(payload)
	return body + "." + base64.RawURLEncoding.EncodeToString(sign(key, body))
}

func unseal(key []byte, cookie string, now time.Time) (sealed, error) {
	body, signature, found := strings.Cut(cookie, ".")
	if !found {
		return sealed{}, errState
	}
	given, err := base64.RawURLEncoding.DecodeString(signature)
	if err != nil || !hmac.Equal(given, sign(key, body)) {
		return sealed{}, errState
	}
	payload, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil {
		return sealed{}, errState
	}
	var value sealed
	if json.Unmarshal(payload, &value) != nil || now.Unix() > value.Expires {
		return sealed{}, errState
	}
	return value, nil
}

func sign(key []byte, body string) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(body))
	return mac.Sum(nil)
}
